import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import db from '@nangohq/database';
import { customerKeyService, seeders } from '@nangohq/shared';

import { isError, runServer } from '../utils/tests.js';

let api: Awaited<ReturnType<typeof runServer>>;

describe('API key IP allowlist', () => {
    beforeAll(async () => {
        api = await runServer();
    });

    afterAll(() => {
        api.server.close();
    });

    async function listIntegrations(token: string, forwardedFor?: string) {
        return await api.fetch('/integrations', { method: 'GET', token, ...(forwardedFor ? { headers: { 'X-Forwarded-For': forwardedFor } } : {}) });
    }

    it('should authenticate an environment API key only from an address in its allowlist', async () => {
        const { account, env } = await seeders.seedAccountEnvAndUser({ plan: { has_api_key_ip_allowlist: true } });
        const key = (
            await customerKeyService.createApiKey(db.knex, {
                accountId: account.id,
                environmentId: env.id,
                displayName: 'restricted',
                allowedIps: ['203.0.113.0/24']
            })
        ).unwrap();

        expect((await listIntegrations(key.secret, '203.0.113.9')).res.status).toBe(200);

        for (const forwardedFor of ['198.51.100.1', undefined]) {
            const res = await listIntegrations(key.secret, forwardedFor);
            expect(res.res.status, String(forwardedFor)).toBe(401);
            isError(res.json);
            expect(res.json.error.code).toBe('unknown_account');
        }
    });

    it('should stop applying the allowlist when the plan loses the feature', async () => {
        const { account, env } = await seeders.seedAccountEnvAndUser({ plan: { has_api_key_ip_allowlist: true } });
        const key = (
            await customerKeyService.createApiKey(db.knex, {
                accountId: account.id,
                environmentId: env.id,
                displayName: 'restricted',
                allowedIps: ['203.0.113.9']
            })
        ).unwrap();
        expect((await listIntegrations(key.secret, '198.51.100.1')).res.status).toBe(401);

        await db.knex('plans').where({ account_id: account.id }).update({ has_api_key_ip_allowlist: false });

        expect((await listIntegrations(key.secret, '198.51.100.1')).res.status).toBe(200);
    });

    it('should use the address added by the last proxy, not one the client sent', async () => {
        const { account, env } = await seeders.seedAccountEnvAndUser({ plan: { has_api_key_ip_allowlist: true } });
        const key = (
            await customerKeyService.createApiKey(db.knex, {
                accountId: account.id,
                environmentId: env.id,
                displayName: 'restricted',
                allowedIps: ['203.0.113.9']
            })
        ).unwrap();

        expect((await listIntegrations(key.secret, '203.0.113.9, 198.51.100.1')).res.status).toBe(401);
        expect((await listIntegrations(key.secret, '198.51.100.1, 203.0.113.9')).res.status).toBe(200);
    });

    it('should authenticate an account API key only from an address in its allowlist', async () => {
        const { account, env } = await seeders.seedAccountEnvAndUser({ plan: { has_api_key_ip_allowlist: true } });
        const key = (
            await customerKeyService.createAccountApiKey(db.knex, {
                accountId: account.id,
                displayName: 'restricted',
                scopes: ['account:*'],
                allowedIps: ['203.0.113.9']
            })
        ).unwrap();
        const listKeys = async (forwardedFor: string) =>
            await api.fetch('/environments/:environmentUuid/api-keys', {
                method: 'GET',
                token: key.secret,
                params: { environmentUuid: env.uuid },
                query: {},
                headers: { 'X-Forwarded-For': forwardedFor }
            });

        expect((await listKeys('203.0.113.9')).res.status).toBe(200);
        expect((await listKeys('198.51.100.1')).res.status).toBe(401);
    });
});
