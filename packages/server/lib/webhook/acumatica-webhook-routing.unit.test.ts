import { describe, expect, it, vi } from 'vitest';

import { logContextGetter } from '@nangohq/logs';
import { NangoError, seeders } from '@nangohq/shared';
import { getTestConfig } from '@nangohq/shared/lib/seeders/config.seeder.js';

import route from './acumatica-webhook-routing.js';
import { InternalNango } from './internal-nango.js';

const secrets = { 'tenant-a': 'connection-secret-aaaa', 'tenant-b': 'connection-secret-bbbb' };

function setup(connectionSecrets: Record<string, unknown> = secrets) {
    const nango = new InternalNango({
        team: seeders.getTestTeam(),
        environment: seeders.getTestEnvironment(),
        plan: seeders.getTestPlan(),
        integration: getTestConfig({ provider: 'acumatica' }),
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

function expectError(result: Awaited<ReturnType<typeof route>>, type: string, status: number) {
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
        expect(result.error).toBeInstanceOf(NangoError);
        expect(result.error).toMatchObject({ type, status });
    }
}

const body = { Query: 'Cases', CompanyId: 'MyTenant', Id: '1af4d140-5321-41f2-a2ec-50b67f577c6c', Inserted: [{ CaseID: '000123' }], Deleted: [] };
const query = { nangoConnectionId: 'tenant-a' };
const header = (secret: string) => ({ 'x-nango-webhook-secret': secret });

describe('Acumatica webhook routing', () => {
    it.each([undefined, {}, { nangoConnectionId: '' }])('rejects a missing connection ID before lookup: %j', async (query) => {
        const { nango, lookup, execute } = setup();
        expectError(await route(nango, header(secrets['tenant-a']), body, '', query), 'webhook_missing_connection_id', 400);
        expect(lookup).not.toHaveBeenCalled();
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects a missing secret header before lookup', async () => {
        const { nango, lookup, execute } = setup();
        expectError(await route(nango, {}, body, '', query), 'webhook_missing_signature', 401);
        expect(lookup).not.toHaveBeenCalled();
        expect(execute).not.toHaveBeenCalled();
    });

    it.each(Object.entries(secrets))('authenticates %s only with its own secret and preserves the payload', async (connectionId, secret) => {
        const { nango, lookup, execute } = setup();
        const result = await route(nango, header(secret), body, JSON.stringify(body), { nangoConnectionId: connectionId });
        expect(lookup).toHaveBeenCalledWith(connectionId);
        expect(execute).toHaveBeenCalledWith({ payload: body, webhookType: 'Query', connectionIdentifierValue: connectionId, propName: 'connectionId' });
        expect(result.unwrap()).toEqual({ content: { status: 'success' }, statusCode: 200, connectionIds: [connectionId], toForward: body });

        execute.mockClear();
        const otherSecret = Object.values(secrets).find((value) => value !== secret)!;
        expectError(await route(nango, header(otherSecret), body, '', { nangoConnectionId: connectionId }), 'webhook_invalid_signature', 401);
        expect(execute).not.toHaveBeenCalled();
    });

    it.each([null, '', 123, 'too-short', 'another-tenant-secret'])('rejects a missing, invalid, short, or mismatched connection secret: %s', async (secret) => {
        const { nango, execute } = setup({ 'tenant-a': secret });
        const presented = typeof secret === 'string' && secret === 'too-short' ? secret : secrets['tenant-a'];
        expectError(await route(nango, header(presented), body, '', query), 'webhook_invalid_signature', 401);
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects unknown connections without dispatching', async () => {
        const { nango, execute } = setup({});
        expectError(await route(nango, header(secrets['tenant-a']), body, '', query), 'webhook_invalid_signature', 401);
        expect(execute).not.toHaveBeenCalled();
    });

    it('ignores a secret sent as a query parameter', async () => {
        const { nango, execute } = setup();
        expectError(await route(nango, {}, body, '', { ...query, nangoWebhookSecret: secrets['tenant-a'] }), 'webhook_missing_signature', 401);
        expect(execute).not.toHaveBeenCalled();
    });
});
