import crypto from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { logContextGetter } from '@nangohq/logs';
import { NangoError, seeders } from '@nangohq/shared';
import { getTestConfig } from '@nangohq/shared/lib/seeders/config.seeder.js';

import route from './atlassian-service-account-webhook-routing.js';
import { InternalNango } from './internal-nango.js';

const secrets: Record<string, unknown> = { 'site-a': 'site-a-webhook-secret', 'tenant:a/b c': 'awkward-id-webhook-secret', 'no-secret': undefined };

function setup() {
    const nango = new InternalNango({
        team: seeders.getTestTeam(),
        environment: seeders.getTestEnvironment(),
        plan: seeders.getTestPlan(),
        integration: getTestConfig({ provider: 'atlassian-service-account-oauth2', custom: { webhookSecret: 'integration-level-secret' } }),
        request: { method: 'POST', path: '/webhook', headers: {}, query: {}, body: null },
        logContextGetter
    });
    const lookup = vi
        .spyOn(nango, 'getConnectionForWebhook')
        .mockImplementation((connectionId) =>
            Promise.resolve(connectionId in secrets ? { connectionId, metadata: secrets[connectionId] ? { webhookSecret: secrets[connectionId] } : {} } : null)
        );
    const execute = vi
        .spyOn(nango, 'executeScriptForWebhooks')
        .mockImplementation(({ connectionIdentifierValue }) =>
            Promise.resolve({ connectionIds: connectionIdentifierValue ? [connectionIdentifierValue] : [], connectionMetadata: {} })
        );
    const markUnverified = vi.spyOn(nango, 'markUnverified').mockImplementation(() => undefined);
    return { nango, lookup, execute, markUnverified };
}

const body = {
    webhookEvent: 'jira:issue_updated',
    timestamp: 1797413494877,
    issue: { id: '10001', key: 'PROJ-1', self: 'https://site-b.atlassian.net/rest/api/2/10001' }
};
const rawBody = JSON.stringify(body);

function sign(secret: string, payload: string = rawBody): Record<string, string> {
    return { 'x-hub-signature': `sha256=${crypto.createHmac('sha256', secret).update(payload).digest('hex')}` };
}

function expectError(result: Awaited<ReturnType<typeof route>>, type: string) {
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
        expect(result.error).toBeInstanceOf(NangoError);
        expect(result.error).toMatchObject({ type });
    }
}

describe('Atlassian service account webhook routing', () => {
    it.each(['site-a', 'tenant:a/b c'])('routes a delivery signed with the connection’s own secret to %s', async (connectionId) => {
        const { nango, lookup, execute, markUnverified } = setup();

        const result = await route(nango, sign(secrets[connectionId] as string), body, rawBody, { nangoConnectionId: connectionId });

        expect(lookup).toHaveBeenCalledWith(connectionId);
        expect(execute).toHaveBeenCalledWith({ payload: body, webhookType: 'webhookEvent', connectionIdentifierValue: connectionId, propName: 'connectionId' });
        expect(markUnverified).not.toHaveBeenCalled();
        expect(result.unwrap()).toEqual({ content: { status: 'success' }, statusCode: 200, connectionIds: [connectionId], toForward: body });
    });

    it.each([undefined, {}, { nangoConnectionId: '' }])('rejects a missing connection ID before lookup: %j', async (query) => {
        const { nango, lookup, execute } = setup();

        expectError(await route(nango, sign('site-a-webhook-secret'), body, rawBody, query), 'webhook_missing_connection_id');
        expect(lookup).not.toHaveBeenCalled();
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects a delivery without a signature before lookup', async () => {
        const { nango, lookup, execute } = setup();

        expectError(await route(nango, {}, body, rawBody, { nangoConnectionId: 'site-a' }), 'webhook_missing_signature');
        expect(lookup).not.toHaveBeenCalled();
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects a delivery signed with another connection’s secret', async () => {
        const { nango, execute } = setup();

        expectError(await route(nango, sign('awkward-id-webhook-secret'), body, rawBody, { nangoConnectionId: 'site-a' }), 'webhook_invalid_signature');
        expect(execute).not.toHaveBeenCalled();
    });

    it('ignores the integration-level webhook secret', async () => {
        const { nango, execute } = setup();

        expectError(await route(nango, sign('integration-level-secret'), body, rawBody, { nangoConnectionId: 'site-a' }), 'webhook_invalid_signature');
        expect(execute).not.toHaveBeenCalled();
    });

    it('returns the same error for an unknown connection, one without a secret and a wrong signature', async () => {
        const { nango, execute, markUnverified } = setup();
        const headers = sign('guessed-secret');

        const results = await Promise.all(
            ['unknown', 'no-secret', 'site-a'].map((nangoConnectionId) => route(nango, headers, body, rawBody, { nangoConnectionId }))
        );

        const errors = results.map((result) => {
            const error = result.isErr() ? (result.error as NangoError) : null;
            return error ? { type: error.type, message: error.message, status: error.status } : null;
        });
        expect(errors[0]).toMatchObject({ type: 'webhook_invalid_signature' });
        expect(errors[1]).toEqual(errors[0]);
        expect(errors[2]).toEqual(errors[0]);
        expect(execute).not.toHaveBeenCalled();
        expect(markUnverified).not.toHaveBeenCalled();
    });

    it('rejects a body changed after signing', async () => {
        const { nango, execute } = setup();
        const tampered = JSON.stringify({ ...body, webhookEvent: 'jira:issue_deleted' });

        expectError(await route(nango, sign('site-a-webhook-secret'), body, tampered, { nangoConnectionId: 'site-a' }), 'webhook_invalid_signature');
        expect(execute).not.toHaveBeenCalled();
    });
});
