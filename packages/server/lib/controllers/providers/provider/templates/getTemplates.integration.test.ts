import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import db from '@nangohq/database';
import { customerKeyService, seeders } from '@nangohq/shared';

import { isError, isSuccess, runServer, shouldBeProtected } from '../../../../utils/tests.js';

const route = '/providers/:provider/templates';
let api: Awaited<ReturnType<typeof runServer>>;

async function seedWithScopes(scopes: string[]) {
    const seed = await seeders.seedAccountEnvAndUser();
    await db.knex('customer_keys').where('id', seed.apiKey.id).update({ scopes });
    return seed;
}

describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    it('should be protected', async () => {
        const res = await api.fetch(route, { method: 'GET', params: { provider: 'github' } });

        shouldBeProtected(res);
    });

    it('should not require a specific scope (public catalog data)', async () => {
        const seed = await seedWithScopes(['environment:connections:read']);

        const res = await api.fetch(route, { method: 'GET', token: seed.apiKey.secret, params: { provider: 'github' } });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
    });

    it('should deny an account-only key without an environment binding', async () => {
        const { account } = await seeders.seedAccountEnvAndUser();
        const accountKey = (
            await customerKeyService.createAccountApiKey(db.knex, {
                accountId: account.id,
                displayName: 'Account only',
                scopes: ['account:*']
            })
        ).unwrap();

        const res = await api.fetch(route, { method: 'GET', token: accountKey.secret, params: { provider: 'github' } });

        expect(res.res.status).toBe(403);
        isError(res.json);
        expect(res.json.error.code).toBe('forbidden');
    });

    it('should return template functions for a known provider', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github' } });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.data.length).toBeGreaterThan(0);

        const issues = res.json.data.find((value) => value.name === 'sync-issues');
        expect(issues).toMatchObject({ name: 'sync-issues', type: 'sync' });
        // The public catalog listing carries no deployment metadata.
        expect(issues).not.toHaveProperty('source');
        expect(issues).not.toHaveProperty('id');
    });

    it('should return an empty array for a provider with no templates', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'definitely-not-a-real-provider' } });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.data).toStrictEqual([]);
    });
});
