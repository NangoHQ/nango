import { Readable } from 'node:stream';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { records } from '@nangohq/records';
import { NangoError, productTracking, withProductTrackingContext } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import { buildSessionTools } from '../../../../services/agentSessionToolCatalog.service/index.js';
import proxyService, { ProxyServiceError } from '../../../../services/proxy.service.js';
import { egressTelemetryRecorder } from '../../../../utils/egressTelemetry.js';
import { PublicMcpError } from '../../../mcp/utils.js';
import { proxyTool } from './proxy.js';

import type { ProxyServiceResponse } from '../../../../services/proxy.service.js';
import type { AgentSessionMcpContext } from '../sessionTool.js';
import type { UpsertSummary } from '@nangohq/records';
import type { AgentSession, AgentSessionCompiledToolset, AgentSessionResolvedConnections, DBEnvironment, DBTeam } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { MockInstance } from 'vitest';

// Storing a result rereads the session to check it has not ended, and unit tests have no database.
vi.mock('../../../../services/agentSession.service.js', async () => {
    const { Ok } = await import('@nangohq/utils');
    return { getAgentSession: () => Promise.resolve(Ok({ endedAt: null })) };
});

const TOOLSET: AgentSessionCompiledToolset = {
    notion: {
        provider: 'notion',
        pinned: [{ name: 'read_doc', description: 'read a doc' }],
        searchable: []
    },
    // In the toolset but with no connection resolved for it.
    slack: { provider: 'slack', pinned: [], searchable: [] },
    // An API key provider, whose credential rides in x-api-key rather than authorization.
    autosana: { provider: 'autosana', pinned: [], searchable: [] }
};

const CONNECTIONS: AgentSessionResolvedConnections = {
    notion: { integrationId: 'notion', provider: 'notion', connectionId: 'notion-acme', internalConnectionId: 10, configId: 20 },
    autosana: { integrationId: 'autosana', provider: 'autosana', connectionId: 'autosana-acme', internalConnectionId: 11, configId: 21 }
};

function context(metaTools: Partial<AgentSession['metaTools']> = {}): AgentSessionMcpContext {
    const session: AgentSession = {
        id: 'session-1',
        environmentId: 1,
        accountId: 1,
        resolvedConnections: CONNECTIONS,
        compiledToolset: TOOLSET,
        metaTools: { nangoToolSearch: true, nangoExecute: true, nangoProxy: true, nangoCreateConnection: { enabled: false, tags: {} }, ...metaTools },
        expiresAt: new Date(),
        endedAt: null,
        endedReason: null,
        createdAt: new Date(),
        updatedAt: new Date()
    };

    return {
        account: { id: 1 } as DBTeam,
        environment: { id: 42, name: 'dev' } as DBEnvironment,
        plan: null,
        session,
        callable: buildSessionTools(session).callable
    };
}

function jsonResponse(body: unknown, status = 200, outcome: ProxyServiceResponse['outcome'] = 'success'): ProxyServiceResponse {
    return {
        outcome,
        status,
        headers: { 'content-type': 'application/json' },
        body: Readable.from([Buffer.from(JSON.stringify(body))]),
        complete: vi.fn().mockResolvedValue(undefined)
    } as unknown as ProxyServiceResponse;
}

const PURPOSE = { goal: 'find the roadmap doc', intent: 'no tool reads a page, a read page tool would' };

async function callProxy(args: Record<string, unknown>) {
    return await proxyTool.handler({ ...PURPOSE, ...args }, context());
}

function errorOf(result: Result<unknown>): Error {
    if (result.isOk()) {
        expect.fail(`Expected an error, got ${JSON.stringify(result.value)}`);
    }
    return result.error;
}

function codeOf(result: Result<unknown>): string | undefined {
    const error = errorOf(result);
    return error instanceof PublicMcpError ? error.code : undefined;
}

describe('proxyTool', () => {
    beforeEach(() => {
        vi.spyOn(egressTelemetryRecorder, 'record').mockImplementation(vi.fn());
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('proxies on the connection the session resolved, which the agent never passes', async () => {
        const request = vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ ok: true })) });

        const result = await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1' });

        expect(result.unwrap()).toStrictEqual({ status: 200, headers: { 'content-type': 'application/json' }, body: { ok: true } });
        expect(request).toHaveBeenCalledWith(
            expect.objectContaining({
                integrationId: 'notion',
                connectionId: 'notion-acme',
                method: 'GET',
                endpoint: '/v1/pages/1'
            })
        );
    });

    it('stamps the session as the actor of the proxy call', async () => {
        const request = vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ ok: true })) });

        await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1' });

        expect(request).toHaveBeenCalledWith(expect.objectContaining({ actor: { kind: 'session', id: 'session-1' } }));
    });

    it('puts the goal and the intent on the proxy operation', async () => {
        const request = vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ ok: true })) });

        await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1' });

        expect(request).toHaveBeenCalledWith(expect.objectContaining({ logMeta: PURPOSE }));
    });

    it.each(['goal', 'intent'])('rejects a request without a %s', async (field) => {
        const request = vi.spyOn(proxyService, 'request');

        const result = await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1', [field]: undefined });

        expect(errorOf(result).message).toContain(field);
        expect(request).not.toHaveBeenCalled();
    });

    it('appends query parameters and sends a JSON body', async () => {
        const request = vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ ok: true })) });

        await callProxy({
            integration: 'notion',
            method: 'POST',
            path: '/v1/search',
            query_params: { page: 2, filter: ['a', 'b'] },
            body: { query: 'roadmap' }
        });

        expect(request).toHaveBeenCalledWith(
            expect.objectContaining({
                endpoint: '/v1/search?page=2&filter=a&filter=b',
                body: { query: 'roadmap' },
                headers: { 'content-type': 'application/json' }
            })
        );
    });

    it('rejects an integration the session does not have', async () => {
        const request = vi.spyOn(proxyService, 'request');

        const result = await callProxy({ integration: 'github', method: 'GET', path: '/user' });

        expect(errorOf(result).message).toBe("Integration 'github' is not one of this session's integrations. Use one this session has.");
        expect(codeOf(result)).toBe('unknown_integration');
        expect(request).not.toHaveBeenCalled();
    });

    it('rejects an integration the session resolved no connection for', async () => {
        const request = vi.spyOn(proxyService, 'request');

        const result = await callProxy({ integration: 'slack', method: 'GET', path: '/api/auth.test' });

        expect(errorOf(result).message).toBe(
            "Integration 'slack' has no connection in this session, so no request to it can be authenticated. Tell the user they need to connect it, and carry on with the tools you do have."
        );
        expect(codeOf(result)).toBe('integration_not_connected');
        expect(request).not.toHaveBeenCalled();
    });

    it('tells the agent a new session is needed when the connection was deleted', async () => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({
            result: Err(new ProxyServiceError({ code: 'connection_not_found', message: 'Connection not found', status: 404 }))
        });

        const result = await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1' });

        expect(errorOf(result).message).toBe(
            "The connection this session uses for 'notion' was deleted, so nothing on it can run and it cannot be reconnected here. Tell the user a new session is needed to use it again."
        );
        expect(codeOf(result)).toBe('connection_deleted');
    });

    it('tells the agent to wait when the provider itself refused the credential refresh', async () => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({
            result: Err(
                new ProxyServiceError({
                    code: 'credentials_refresh_failed',
                    message:
                        "Failed to get connection credentials: 'The external API returned an error when trying to refresh the access token. Please try again later.'",
                    status: 400,
                    cause: new NangoError('refresh_token_external_error')
                })
            )
        });

        const result = await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1' });

        expect(codeOf(result)).toBe('temporarily_unavailable');
        expect(errorOf(result).message).toContain('Try the call again in a moment');
        expect(errorOf(result).message).not.toContain('reconnected');
    });

    it.each([
        { label: 'a path that is not rooted', method: 'GET', path: 'v1/pages', expected: 'must start with "/"' },
        { label: 'a path carrying a URL fragment', method: 'GET', path: '/v1/pages#frag', expected: 'URL fragments are not supported in proxy paths.' },
        { label: 'a method the proxy does not take', method: 'TRACE', path: '/v1/pages', expected: 'method' },
        { label: 'a connection the agent tried to choose', method: 'GET', path: '/v1/pages', expected: 'connection_id', extra: { connection_id: 'other' } }
    ])('rejects $label before reaching the proxy', async ({ method, path, expected, extra }) => {
        const request = vi.spyOn(proxyService, 'request');

        const result = await callProxy({ integration: 'notion', method, path, ...extra });

        expect(errorOf(result).message).toContain(expected);
        expect(codeOf(result)).toBe('invalid_input');
        expect(request).not.toHaveBeenCalled();
    });

    it.each(['authorization', 'Authorization', 'cookie', 'proxy-authorization'])('refuses to forward the %s credential header', async (header) => {
        const request = vi.spyOn(proxyService, 'request');

        const result = await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1', headers: { [header]: 'attacker' } });

        expect(errorOf(result).message).toContain(`cannot be passed: ${header}`);
        expect(codeOf(result)).toBe('invalid_input');
        expect(request).not.toHaveBeenCalled();
    });

    it('still forwards ordinary headers', async () => {
        const request = vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ ok: true })) });

        await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1', headers: { 'notion-version': '2022-06-28' } });

        expect(request).toHaveBeenCalledWith(expect.objectContaining({ headers: { 'notion-version': '2022-06-28' } }));
    });

    it("rejects the provider's own credential header, which is not always authorization", async () => {
        const request = vi.spyOn(proxyService, 'request');

        const result = await callProxy({ integration: 'autosana', method: 'GET', path: '/runs', headers: { 'X-Api-Key': 'attacker' } });

        expect(errorOf(result).message).toContain('cannot be passed: X-Api-Key');
        expect(request).not.toHaveBeenCalled();
    });

    it('forwards hop-by-hop headers, which every proxy entrypoint still does', async () => {
        const request = vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ ok: true })) });

        await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1', headers: { 'transfer-encoding': 'chunked' } });

        expect(request).toHaveBeenCalledWith(expect.objectContaining({ headers: { 'transfer-encoding': 'chunked' } }));
    });

    it('allows a provider header that is a constant rather than a credential', async () => {
        const request = vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ ok: true })) });

        // notion templates notion-version, but as a fixed value, so it carries no credential.
        await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1', headers: { 'notion-version': '2022-02-22' } });

        expect(request).toHaveBeenCalledWith(expect.objectContaining({ headers: { 'notion-version': '2022-02-22' } }));
    });

    it("does not reject another provider's credential header", async () => {
        const request = vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ ok: true })) });

        // x-api-key is autosana's credential, not notion's, so notion has no reason to refuse it.
        await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages/1', headers: { 'x-api-key': 'fine-here' } });

        expect(request).toHaveBeenCalledWith(expect.objectContaining({ headers: { 'x-api-key': 'fine-here' } }));
    });

    it('rejects an integration id that is not a provider config key', async () => {
        const request = vi.spyOn(proxyService, 'request');

        const result = await callProxy({ integration: 'not/a/key', method: 'GET', path: '/v1/pages/1' });

        expect(errorOf(result).message).toContain('integration');
        expect(request).not.toHaveBeenCalled();
    });

    it('is enabled only when the session turned the meta tool on', () => {
        expect(proxyTool.isEnabled({ nangoToolSearch: true, nangoExecute: true, nangoProxy: true, nangoCreateConnection: { enabled: false, tags: {} } })).toBe(
            true
        );
        expect(proxyTool.isEnabled({ nangoToolSearch: true, nangoExecute: true, nangoProxy: false, nangoCreateConnection: { enabled: false, tags: {} } })).toBe(
            false
        );
    });
});

describe('proxyTool analytics', () => {
    const capture = vi.fn();
    const realClient = productTracking.client;

    beforeEach(() => {
        capture.mockClear();
        productTracking.client = { capture, groupIdentify: vi.fn() } as unknown as typeof productTracking.client;
        vi.spyOn(egressTelemetryRecorder, 'record').mockImplementation(vi.fn());
    });

    afterEach(() => {
        productTracking.client = realClient;
        vi.restoreAllMocks();
    });

    // The account comes from the tracking context middleware, which is what a request enters.
    async function callProxyInRequest(args: Record<string, unknown>) {
        return await withProductTrackingContext(
            () => ({ team: { id: 42, name: 'Acme' } as DBTeam }),
            async () => await callProxy(args)
        );
    }

    function onlyEvent() {
        expect(capture).toHaveBeenCalledTimes(1);
        return capture.mock.calls[0]![0] as { event: string; properties: Record<string, unknown> };
    }

    it('records a completed request', async () => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ ok: true })) });

        await callProxyInRequest({ integration: 'notion', method: 'GET', path: '/v1/pages/1' });

        const { event, properties } = onlyEvent();
        expect(event).toBe('agents:proxy_request_complete');
        expect(properties).toMatchObject({
            agent_session_id: 'session-1',
            integration_id: 'notion',
            provider: 'notion',
            http_method: 'GET',
            endpoint: '/v1/pages/1',
            http_status: 200,
            ...PURPOSE
        });
    });

    // A provider 4xx or 5xx is returned to the agent as a result, so only the outcome says it failed.
    it('records a provider error as a failed request', async () => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ error: 'slow down' }, 429, 'upstream_error')) });

        await callProxyInRequest({ integration: 'notion', method: 'GET', path: '/v1/pages/1' });

        expect(onlyEvent().properties).toMatchObject({ http_status: 429, error_code: 'upstream_error' });
    });

    it.each([
        {
            provider: 'Notion',
            body: { object: 'error', status: 400, code: 'validation_error', message: 'body.parent.page_id should be defined' },
            code: 'validation_error'
        },
        {
            provider: 'Stripe',
            body: { error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such customer' } },
            code: 'resource_missing'
        },
        { provider: 'Google', body: { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Invalid value' } }, code: 'INVALID_ARGUMENT' },
        { provider: 'Slack', body: { ok: false, error: 'channel_not_found' }, code: 'channel_not_found' },
        { provider: 'Salesforce', body: [{ errorCode: 'INVALID_FIELD', message: 'No such column' }], code: 'INVALID_FIELD' },
        { provider: 'HubSpot', body: { status: 'error', category: 'VALIDATION_ERROR', message: 'Property values were not valid' }, code: 'VALIDATION_ERROR' },
        { provider: 'a GraphQL API', body: { errors: [{ message: 'Argument not valid', extensions: { code: 'INVALID_INPUT' } }] }, code: 'INVALID_INPUT' },
        { provider: 'Twilio', body: { code: 21211, message: "The 'To' number is not a valid phone number.", status: 400 }, code: '21211' },
        { provider: 'Meta', body: { error: { message: 'Invalid OAuth access token', type: 'OAuthException', code: 190 } }, code: '190' }
    ])('records the error code $provider answered with', async ({ body, code }) => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse(body, 400, 'upstream_error')) });

        await callProxyInRequest({ integration: 'notion', method: 'POST', path: '/v1/pages' });

        expect(onlyEvent().properties).toMatchObject({ is_success: false, http_status: 400, error_code: 'upstream_error', provider_error_code: code });
    });

    it('records no provider error code when the provider answered with only a message', async () => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({
            result: Ok(jsonResponse({ error: 'Contact jane@acme.com already exists' }, 409, 'upstream_error'))
        });

        await callProxyInRequest({ integration: 'notion', method: 'POST', path: '/v1/pages' });

        const { properties } = onlyEvent();
        expect(properties).toMatchObject({ is_success: false, error_code: 'upstream_error' });
        expect(properties).not.toHaveProperty('provider_error_code');
    });

    // A failure before the provider answered carries Nango's status, so reporting it would read as the provider's.
    it('records a request that never reached the provider without a status', async () => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({
            result: Err(new ProxyServiceError({ code: 'proxy_request_failed', message: 'nope', status: 400, providerCode: 'bad_gateway' }))
        });

        await callProxyInRequest({ integration: 'notion', method: 'GET', path: '/v1/pages/1' });

        const { properties } = onlyEvent();
        expect(properties).not.toHaveProperty('http_status');
        expect(properties).toMatchObject({ error_code: 'proxy_request_failed', provider_error_code: 'bad_gateway' });
    });

    it('records which integration an invalid request was for and why it was rejected, without its input', async () => {
        await callProxyInRequest({ integration: 'notion', method: 'GET', path: 'v1/pages/1', connection_id: 'other' });

        const { properties } = onlyEvent();
        expect(properties).toMatchObject({
            integration_id: 'notion',
            http_method: 'GET',
            error_code: 'invalid_input',
            invalid_arguments: 'path: invalid_format, connection_id: unrecognized_key'
        });
        expect(properties).not.toHaveProperty('endpoint');
        expect(properties).not.toHaveProperty('goal');
        expect(properties).not.toHaveProperty('intent');
    });

    it('leaves out an integration that is itself the invalid argument', async () => {
        await callProxyInRequest({ integration: 'not/a/key', method: 'GET', path: '/v1/pages/1' });

        const { properties } = onlyEvent();
        expect(properties).not.toHaveProperty('integration_id');
        expect(properties).toMatchObject({ invalid_arguments: 'integration: invalid_format' });
    });

    it('records a credential header as the reason a request was rejected', async () => {
        await callProxyInRequest({ integration: 'notion', method: 'GET', path: '/v1/pages/1', headers: { authorization: 'attacker' } });

        expect(onlyEvent().properties).toMatchObject({ error_code: 'invalid_input', invalid_arguments: 'headers: credential_header' });
    });

    it('records a request the session rejected before it was made', async () => {
        await callProxyInRequest({ integration: 'slack', method: 'GET', path: '/api/conversations.list' });

        const { properties } = onlyEvent();
        expect(properties).not.toHaveProperty('http_status');
        expect(properties).toMatchObject({ integration_id: 'slack', error_code: 'integration_not_connected' });
    });
});

describe('proxyTool large responses', () => {
    let upsert: MockInstance<typeof records.upsert>;
    const LARGE_BODY = { pages: Array.from({ length: 50 }, (_, i) => ({ id: `page_${i}`, text: 'x'.repeat(500) })) };

    const callWithQueryResult = async () =>
        await proxyTool.handler({ ...PURPOSE, integration: 'notion', method: 'GET', path: '/v1/pages' }, context({ nangoQueryResult: true }));

    beforeEach(() => {
        vi.spyOn(egressTelemetryRecorder, 'record').mockImplementation(vi.fn());
        upsert = vi.spyOn(records, 'upsert').mockResolvedValue(Ok({} as UpsertSummary));
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('stores a large body and keeps the status and headers', async () => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse(LARGE_BODY)) });

        const result = (await callWithQueryResult()).unwrap() as { status: number; headers: unknown; body: Record<string, unknown> };

        expect(result.status).toBe(200);
        expect(result.headers).toEqual({ 'content-type': 'application/json' });
        expect(result.body).toMatchObject({ result_id: expect.any(String), truncated: true, shape: expect.stringContaining('pages: {') });
        expect(result.body).not.toHaveProperty('pages');
        expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ connectionId: 10, model: '_nango_agent_session_session-1' }));
    });

    it('returns a small body in full with its result_id', async () => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse({ id: 'page_1' })) });

        const result = (await callWithQueryResult()).unwrap() as { status: number; body: unknown };

        expect(result.status).toBe(200);
        expect(result.body).toEqual({ result_id: expect.any(String), truncated: false, data: { id: 'page_1' } });
        await vi.waitFor(() => expect(upsert).toHaveBeenCalled());
    });

    it('returns a large provider error in full, since the agent has to read it', async () => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse(LARGE_BODY, 500, 'upstream_error')) });

        const result = (await callWithQueryResult()).unwrap() as { body: unknown };

        expect(result.body).toEqual(LARGE_BODY);
        expect(upsert).not.toHaveBeenCalled();
    });

    it('returns a large body in full when nango_query_result is off', async () => {
        vi.spyOn(proxyService, 'request').mockResolvedValue({ result: Ok(jsonResponse(LARGE_BODY)) });

        const result = await callProxy({ integration: 'notion', method: 'GET', path: '/v1/pages' });

        expect((result.unwrap() as { body: unknown }).body).toEqual(LARGE_BODY);
        expect(upsert).not.toHaveBeenCalled();
    });
});
