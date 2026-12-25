import { describe, expect, it, vi } from 'vitest';

import { logContextGetter } from '@nangohq/logs';
import { getProvider, NangoError, seeders } from '@nangohq/shared';
import { getTestConfig } from '@nangohq/shared/lib/seeders/config.seeder.js';

import route from './basic-auth-connection-routing.js';
import { serviceNowWebhookRouting } from './index.js';
import { InternalNango } from './internal-nango.js';

const secrets = { 'tenant-a': 'connection-secret-a', 'tenant-b': 'connection-secret-b', 'tenant:123': 'secret:with:colons' };

function setup(connectionSecrets: Record<string, unknown> = secrets) {
    const nango = new InternalNango({
        team: seeders.getTestTeam(),
        environment: seeders.getTestEnvironment(),
        plan: seeders.getTestPlan(),
        integration: getTestConfig({ provider: 'halo-psa' }),
        request: { method: 'POST', path: '/webhook', headers: {}, query: {}, body: null },
        logContextGetter
    });
    const connections = new Map(Object.entries(connectionSecrets));
    const lookup = vi
        .spyOn(nango, 'getConnectionForWebhook')
        .mockImplementation((connectionId) =>
            Promise.resolve(connections.has(connectionId) ? { connectionId, metadata: { webhookSecret: connections.get(connectionId) } } : null)
        );
    const execute = vi.spyOn(nango, 'executeScriptForWebhooks').mockImplementation(({ connectionIdentifierValue }) =>
        Promise.resolve({
            connectionIds: connectionIdentifierValue ? [connectionIdentifierValue] : [],
            connectionMetadata: {}
        })
    );
    return { nango, lookup, execute };
}

function auth(value = `nango:${secrets['tenant-a']}`) {
    return { authorization: `Basic ${Buffer.from(value).toString('base64')}` };
}

function expectUnauthorized(result: Awaited<ReturnType<typeof route>>, type: string) {
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
        expect(result.error).toBeInstanceOf(NangoError);
        expect(result.error).toMatchObject({ type, status: 401 });
    }
}

const body = { event: 'new ticket logged', ticket: { id: 123 } };
const query = { nangoConnectionId: 'tenant-a' };

describe('Basic authentication for connection webhooks', () => {
    it('binds ServiceNow notifications to the authenticated connection even when the payload names another connection', async () => {
        const { nango, execute } = setup();
        nango.integration.provider = 'servicenow-oauth2-cc';
        const provider = getProvider(nango.integration.provider);
        expect(provider?.webhook_routing_script).toBe('serviceNowWebhookRouting');
        expect(provider?.webhook_allowed_query_params).toEqual(['nangoConnectionId']);
        const payload = { event: 'update', sys_id: 'abcdef0123456789abcdef0123456789', table: 'incident', connectionId: 'tenant-b' };
        const result = await serviceNowWebhookRouting(nango, auth(), payload, JSON.stringify(payload), query);
        expect(result.unwrap()).toMatchObject({ connectionIds: ['tenant-a'], toForward: payload });
        expect(execute).toHaveBeenCalledExactlyOnceWith({ payload, webhookType: 'event', connectionIdentifierValue: 'tenant-a', propName: 'connectionId' });
    });

    it.each([undefined, {}, { nangoConnectionId: '' }])('rejects a missing connection ID before lookup: %j', async (query) => {
        const { nango, lookup, execute } = setup();
        const result = await route(nango, auth(), body, '', query);
        expect(result.isErr()).toBe(true);
        if (result.isErr()) {
            expect(result.error).toBeInstanceOf(NangoError);
            expect(result.error).toMatchObject({ type: 'webhook_missing_connection_id', status: 400 });
        }
        expect(lookup).not.toHaveBeenCalled();
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects an empty password', async () => {
        const { nango, execute } = setup();
        expectUnauthorized(await route(nango, auth('nango:'), body, '', query), 'webhook_invalid_signature');
        expect(execute).not.toHaveBeenCalled();
    });

    it.each(Object.entries(secrets))('authenticates %s only with its own secret and preserves the payload', async (connectionId, secret) => {
        const { nango, lookup, execute } = setup();
        const result = await route(nango, auth(`nango:${secret}`), body, JSON.stringify(body), { nangoConnectionId: connectionId });
        expect(lookup).toHaveBeenCalledWith(connectionId);
        expect(execute).toHaveBeenCalledWith({ payload: body, webhookType: 'event', connectionIdentifierValue: connectionId, propName: 'connectionId' });
        expect(result.unwrap()).toEqual({ content: { status: 'success' }, statusCode: 200, connectionIds: [connectionId], toForward: body });

        execute.mockClear();
        const otherSecret = Object.values(secrets).find((value) => value !== secret);
        expectUnauthorized(await route(nango, auth(`nango:${otherSecret}`), body, '', { nangoConnectionId: connectionId }), 'webhook_invalid_signature');
        expect(execute).not.toHaveBeenCalled();
    });

    it.each([
        ['', 'webhook_missing_token'],
        ['Bearer token', 'webhook_missing_token'],
        ['Basic !!!', 'webhook_missing_token'],
        [auth('no-separator').authorization, 'webhook_invalid_signature'],
        [auth(':password').authorization, 'webhook_invalid_signature'],
        [auth(`tenant-a:${secrets['tenant-a']}`).authorization, 'webhook_invalid_signature'],
        [auth('other:password').authorization, 'webhook_invalid_signature']
    ])('rejects malformed credentials before connection lookup: %s', async (authorization, errorType) => {
        const { nango, lookup, execute } = setup();
        expectUnauthorized(await route(nango, { authorization }, body, '', query), errorType);
        expect(lookup).not.toHaveBeenCalled();
        expect(execute).not.toHaveBeenCalled();
    });

    it.each([null, '', 123, 'another-tenant-secret'])('rejects missing, invalid, or mismatched connection secrets: %s', async (secret) => {
        const { nango, execute } = setup({ 'tenant-a': secret });
        expectUnauthorized(await route(nango, auth(), body, '', query), 'webhook_invalid_signature');
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects unknown connections without dispatching', async () => {
        const { nango, execute } = setup({});
        expectUnauthorized(await route(nango, auth(), body, '', query), 'webhook_invalid_signature');
        expect(execute).not.toHaveBeenCalled();
    });

    it('accepts colons in passwords', async () => {
        const { nango } = setup({ 'tenant-a': 'secret:with:colons' });
        expect((await route(nango, auth('nango:secret:with:colons'), body, '', query)).isOk()).toBe(true);
    });
});
