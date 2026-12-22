import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { catalogStore, listCatalogEntries, remoteFileService, seeders } from '@nangohq/shared';

import { isError, isSuccess, runServer, shouldBeProtected } from '../../../../utils/tests.js';

const route = '/providers/:provider/templates/:name/code';
let api: Awaited<ReturnType<typeof runServer>>;

/** No published provider has a sync and an action sharing a name, so give anthropic an action named after its `models` sync. */
function addActionNamedLikeSync() {
    const anthropic = catalogStore.getEntry('anthropic');
    const action = anthropic?.actions[0];
    if (!anthropic || !action) {
        throw new Error('Expected anthropic catalog actions');
    }
    const withSharedName = { ...anthropic, actions: [...anthropic.actions, { ...action, name: 'models' }] };
    const getEntry = catalogStore.getEntry.bind(catalogStore);
    vi.spyOn(catalogStore, 'getEntry').mockImplementation((provider) => (provider === 'anthropic' ? withSharedName : getEntry(provider)));
}

describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should be protected', async () => {
        const res = await api.fetch(route, { method: 'GET', params: { provider: 'github', name: 'issues' }, query: {} });

        shouldBeProtected(res);
    });

    it('should return the source of a catalog function', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const getFileSpy = vi.spyOn(remoteFileService, 'getFile').mockResolvedValue('sync source');

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github', name: 'sync-issues' }, query: {} });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json).toStrictEqual({ type: 'sync', code: 'sync source' });
        expect(getFileSpy).toHaveBeenCalledWith(expect.stringMatching(/^templates-zero\/github\/syncs\/sync-issues\/[0-9a-f]{64}\.ts$/));
    });

    it.skip.each([undefined, 'tool'] as const)('returns catalog tool source: %s', async (type) => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const definition = listCatalogEntries('replicate').find((entry) => entry.type === 'tool');
        if (definition?.type !== 'tool') {
            throw new Error('Expected a catalog tool fixture');
        }
        const getFileSpy = vi.spyOn(remoteFileService, 'getFile').mockResolvedValue('tool source');

        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: definition.provider, name: definition.name },
            query: type ? { type } : {}
        });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json).toStrictEqual({ type: 'tool', code: 'tool source' });
        expect(getFileSpy).toHaveBeenCalledWith(definition.location.ts);
    });

    it('should read aliased providers from the folder they point to', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const getFileSpy = vi.spyOn(remoteFileService, 'getFile').mockResolvedValue('sync source');

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'airtable-pat', name: 'sync-bases' }, query: {} });

        expect(res.res.status).toBe(200);
        expect(getFileSpy).toHaveBeenCalledWith(expect.stringMatching(/^templates-zero\/airtable\/syncs\/sync-bases\/[0-9a-f]{64}\.ts$/));
    });

    it('should reject a name shared by several types', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        addActionNamedLikeSync();

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'anthropic', name: 'models' }, query: {} });

        expect(res.res.status).toBe(409);
        isError(res.json);
        expect(res.json.error).toMatchObject({
            code: 'ambiguous_function',
            payload: {
                matches: [
                    { type: 'sync', name: 'models' },
                    { type: 'action', name: 'models' }
                ]
            }
        });
    });

    it('should use the type to disambiguate', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        addActionNamedLikeSync();
        const getFileSpy = vi.spyOn(remoteFileService, 'getFile').mockResolvedValue('action source');

        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: 'anthropic', name: 'models' },
            query: { type: 'action' }
        });

        expect(res.res.status).toBe(200);
        expect(res.json).toStrictEqual({ type: 'action', code: 'action source' });
        expect(getFileSpy).toHaveBeenCalledWith('templates-zero/anthropic/actions/models.ts');
    });

    it('should return unknown_function for a function missing from the catalog', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const getFileSpy = vi.spyOn(remoteFileService, 'getFile');

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github', name: 'not-a-function' }, query: {} });

        expect(res.res.status).toBe(404);
        isError(res.json);
        expect(res.json.error.code).toBe('unknown_function');
        expect(getFileSpy).not.toHaveBeenCalled();
    });

    it('should return source_unavailable when the source is missing from storage', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        vi.spyOn(remoteFileService, 'getFile').mockRejectedValue(new Error('NoSuchKey'));

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github', name: 'sync-issues' }, query: {} });

        expect(res.res.status).toBe(500);
        isError(res.json);
        expect(res.json.error.code).toBe('source_unavailable');
    });

    it('should reject invalid function names', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github', name: 'issues.ts' }, query: {} });

        expect(res.res.status).toBe(400);
        isError(res.json);
        expect(res.json.error.code).toBe('invalid_uri_params');
    });
});
