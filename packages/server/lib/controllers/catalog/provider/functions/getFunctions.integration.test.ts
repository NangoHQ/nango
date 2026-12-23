import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import db from '@nangohq/database';
import { customerKeyService, seeders } from '@nangohq/shared';

import { isError, isSuccess, runServer, shouldBeProtected } from '../../../../utils/tests.js';

const route = '/catalog/:provider/functions';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    it('requires an API key', async () => {
        const res = await api.fetch(route, { method: 'GET', params: { provider: 'github' }, query: {} });

        shouldBeProtected(res);
    });

    it('accepts a key without a specific scope', async () => {
        const seed = await seeders.seedAccountEnvAndUser();
        await db
            .knex('customer_keys')
            .where('id', seed.apiKey.id)
            .update({ scopes: ['environment:connections:read'] });

        const res = await api.fetch(route, { method: 'GET', token: seed.apiKey.secret, params: { provider: 'github' }, query: {} });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
    });

    it('denies an account-only key without an environment binding', async () => {
        const { account } = await seeders.seedAccountEnvAndUser();
        const accountKey = (
            await customerKeyService.createAccountApiKey(db.knex, { accountId: account.id, displayName: 'Account only', scopes: ['account:*'] })
        ).unwrap();

        const res = await api.fetch(route, { method: 'GET', token: accountKey.secret, params: { provider: 'github' }, query: {} });

        expect(res.res.status).toBe(403);
        isError(res.json);
        expect(res.json.error.code).toBe('forbidden');
    });

    it('lists functions sorted by name', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github' }, query: { limit: 100 } });

        isSuccess(res.json);
        expect(res.res.status).toBe(200);
        expect(res.json.data.map(({ name }) => name)).toStrictEqual(['create-issue', 'issues', 'list-issues']);
        expect(res.json.data.find(({ name }) => name === 'create-issue')).toStrictEqual({
            name: 'create-issue',
            type: 'tool',
            description: 'Create an issue in a repository.',
            meta: { tags: {}, required_scopes: { all: ['repo'] } }
        });
    });

    it('matches the provider function counts for each type filter', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const provider = await api.fetch('/catalog/:provider', { method: 'GET', token: apiKey.secret, params: { provider: 'github' } });
        const tools = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: 'github' },
            query: { type: 'tool', limit: 100 }
        });
        const syncs = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: 'github' },
            query: { type: 'sync', limit: 100 }
        });

        isSuccess(provider.json);
        isSuccess(tools.json);
        isSuccess(syncs.json);
        expect(tools.json.pagination.total).toBe(provider.json.data.function_counts.tool);
        expect(syncs.json.pagination.total).toBe(provider.json.data.function_counts.sync);
        expect(tools.json.data.every(({ type }) => type === 'tool')).toBe(true);
        expect(syncs.json.data.every(({ type }) => type === 'sync')).toBe(true);
    });

    it('returns legacy actions and native tools for type=tool, matching the provider tool count', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const catalogProvider = await api.fetch('/catalog/:provider', { method: 'GET', token: apiKey.secret, params: { provider: 'replicate' } });
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'replicate' }, query: { type: 'tool', limit: 100 } });

        isSuccess(catalogProvider.json);
        isSuccess(res.json);
        // Not the function that runs on webhooks
        expect(res.json.data.map(({ name }) => name)).toStrictEqual(['get-model', 'list-models']);
        expect(res.json.pagination.total).toBe(2);
        expect(catalogProvider.json.data.function_counts.tool).toBe(2);
    });

    it('searches function names', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github' }, query: { search: 'create issue' } });

        isSuccess(res.json);
        expect(res.json.data.map(({ name }) => name)).toContain('create-issue');
        expect(res.json.data.map(({ name }) => name)).not.toContain('list-issues');
    });

    it('paginates', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const firstFour = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: 'github' },
            query: { limit: 4, page: 0 }
        });
        const first = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github' }, query: { limit: 2, page: 0 } });
        const second = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github' }, query: { limit: 2, page: 1 } });

        isSuccess(firstFour.json);
        isSuccess(first.json);
        isSuccess(second.json);
        expect([...first.json.data, ...second.json.data]).toStrictEqual(firstFour.json.data);
        expect(second.json.pagination).toStrictEqual({ total: firstFour.json.pagination.total, page: 1, limit: 2 });
    });

    it('returns an empty list for a provider without catalog functions', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'addepar' }, query: {} });

        isSuccess(res.json);
        expect(res.json).toStrictEqual({ data: [], pagination: { total: 0, page: 0, limit: 20 } });
    });

    it.each(['not-a-provider', 'constructor'])('returns 404 for the unknown provider %s', async (provider) => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider }, query: {} });

        isError(res.json);
        expect(res.res.status).toBe(404);
        expect(res.json.error.code).toBe('not_found');
    });

    it.each([
        ['the action type', { type: 'action' } as Record<string, string>],
        ['a search without letters or digits', { search: '---' }],
        ['an unknown query param', { foo: 'bar' } as Record<string, string>]
    ])('rejects %s', async (_label, query) => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github' }, query });

        isError(res.json);
        expect(res.res.status).toBe(400);
        expect(res.json.error.code).toBe('invalid_query_params');
    });
});
