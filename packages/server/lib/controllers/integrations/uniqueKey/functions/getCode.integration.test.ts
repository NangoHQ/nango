import fs from 'node:fs';

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { functionConfigService, getCatalogEntry, localFileService, remoteFileService, seeders } from '@nangohq/shared';

import { isError, runServer, shouldBeProtected } from '../../../../utils/tests.js';

import type { DBOnEventScript, DBSyncConfig } from '@nangohq/types';

let api: Awaited<ReturnType<typeof runServer>>;

const endpoint = '/integrations/:uniqueKey/functions/:name/code';

async function insertSyncConfig({
    environment_id,
    nango_config_id,
    sync_name,
    type
}: {
    environment_id: number;
    nango_config_id: number;
    sync_name: string;
    type: 'sync' | 'action' | 'on-event';
}) {
    const now = new Date();
    await db.knex.from<DBSyncConfig>('_nango_sync_configs').insert({
        environment_id,
        sync_name,
        type,
        file_location: 'file_location',
        nango_config_id,
        version: '0.0.0',
        source: 'repo',
        active: true,
        runs: 'runs',
        track_deletes: false,
        auto_start: false,
        webhook_subscriptions: [],
        enabled: true,
        created_at: now,
        updated_at: now,
        models: []
    });
}

async function insertOnEventScript({ config_id, name }: { config_id: number; name: string }) {
    const now = new Date();
    await db.knex.from<DBOnEventScript>('on_event_scripts').insert({
        config_id,
        name,
        file_location: 'file_location',
        version: '0.0.0',
        active: true,
        event: 'POST_CONNECTION_CREATION',
        sdk_version: null,
        created_at: now,
        updated_at: now
    });
}

async function insertNativeTool({ environmentId, name, fileLocation = '_LOCAL_FILE_' }: { environmentId: number; name: string; fileLocation?: string }) {
    (
        await functionConfigService.upsert(db.knex, [
            {
                environmentId,
                integrationId: 'github',
                name,
                version: {
                    description: 'Native tool',
                    tags: {},
                    file_location: fileLocation,
                    version: 'test',
                    source: 'repo',
                    trigger: { kind: 'http' },
                    requires: { connection: true, outbound: false, invoke: false },
                    capabilities: { usesRecords: false, usesOutbound: false, usesCheckpoints: false, usesMetadata: false, usesInvoke: false },
                    limits: { concurrency: { perConnection: 'max' } },
                    input_schema_ref: null,
                    output_schema_ref: null,
                    model_schema_refs: [],
                    metadata_schema_ref: null,
                    checkpoint_schema_ref: null,
                    json_schema: {}
                }
            }
        ])
    ).unwrap();
}

function mockLocalSource(code: string) {
    vi.spyOn(fs.promises, 'readFile').mockResolvedValue(code);
    return vi.spyOn(localFileService, 'checkForIntegrationSourceFile').mockReturnValue({ result: true, path: '/source.ts' });
}

describe(`GET ${endpoint}`, () => {
    afterEach(() => vi.restoreAllMocks());

    beforeAll(async () => {
        api = await runServer();
    });

    afterAll(() => {
        api.server.close();
    });

    it('protects the endpoint', async () => {
        const res = await api.fetch(endpoint, {
            method: 'GET',
            params: { uniqueKey: 'github', name: 'get-issues' },
            query: {}
        });

        shouldBeProtected(res);
    });

    it('returns 404 when integration is not found', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();

        const res = await api.fetch(endpoint, {
            method: 'GET',
            token: apiKey.secret,
            params: { uniqueKey: 'missing', name: 'get-issues' },
            query: {}
        });

        expect(res.res.status).toBe(404);
        isError(res.json);
        expect(res.json.error.code).toBe('not_found');
    });

    it('returns 404 when function name does not exist for the integration', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');

        const res = await api.fetch(endpoint, {
            method: 'GET',
            token: apiKey.secret,
            params: { uniqueKey: 'github', name: 'missing-function' },
            query: {}
        });

        expect(res.res.status).toBe(404);
        isError(res.json);
        expect(res.json.error.code).toBe('not_found');
    });

    it('does not return catalog function code when the feature is disabled', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'anthropic', 'anthropic');

        const spy = vi.spyOn(getFlags(), 'hasCatalogTools').mockResolvedValue(false);
        try {
            const res = await api.fetch(endpoint, {
                method: 'GET',
                token: apiKey.secret,
                params: { uniqueKey: 'anthropic', name: 'create-message' },
                query: { type: 'action' }
            });

            expect(res.res.status).toBe(404);
            isError(res.json);
            expect(res.json.error.code).toBe('not_found');
            expect(res.json.error.message).toContain('Function');
        } finally {
            spy.mockRestore();
        }
    });

    it('returns catalog function code', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'anthropic', 'anthropic');

        const catalogSpy = vi.spyOn(getFlags(), 'hasCatalogTools').mockResolvedValue(true);
        const getFileSpy = vi.spyOn(remoteFileService, 'getFile').mockResolvedValue('catalog source');
        try {
            const res = await api.fetch(endpoint, {
                method: 'GET',
                token: apiKey.secret,
                params: { uniqueKey: 'anthropic', name: 'create-message' },
                query: { type: 'action' }
            });

            expect(res.res.status).toBe(200);
            expect(res.json).toEqual({ type: 'action', code: 'catalog source' });
            expect(getFileSpy).toHaveBeenCalledWith('templates-zero/anthropic/actions/create-message.ts');
        } finally {
            getFileSpy.mockRestore();
            catalogSpy.mockRestore();
        }
    });

    it.skip('returns catalog tool code', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'replicate', 'replicate');
        const catalog = getCatalogEntry('replicate', 'get-model');
        if (catalog?.type !== 'tool') {
            throw new Error('Expected a catalog tool');
        }

        const catalogSpy = vi.spyOn(getFlags(), 'hasCatalogTools').mockResolvedValue(true);
        const getFileSpy = vi.spyOn(remoteFileService, 'getFile').mockResolvedValue('catalog tool source');
        try {
            const res = await api.fetch(endpoint, {
                method: 'GET',
                token: apiKey.secret,
                params: { uniqueKey: 'replicate', name: 'get-model' },
                query: { type: 'tool' }
            });

            expect(res.res.status).toBe(200);
            expect(res.json).toEqual({ type: 'tool', code: 'catalog tool source' });
            expect(getFileSpy).toHaveBeenCalledWith(catalog.location.ts);
        } finally {
            getFileSpy.mockRestore();
            catalogSpy.mockRestore();
        }
    });

    it('returns the action when a sync and an action share a name and no type is given', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const config = await seeders.createConfigSeed(env, 'github', 'github');

        await insertSyncConfig({ environment_id: env.id, nango_config_id: config.id!, sync_name: 'shared-name', type: 'sync' });
        await insertSyncConfig({ environment_id: env.id, nango_config_id: config.id!, sync_name: 'shared-name', type: 'action' });
        const lookup = mockLocalSource('export default sharedName;');

        const res = await api.fetch(endpoint, {
            method: 'GET',
            token: apiKey.secret,
            params: { uniqueKey: 'github', name: 'shared-name' },
            query: {}
        });

        expect(res.res.status).toBe(200);
        expect(res.json).toEqual({ type: 'action', code: 'export default sharedName;' });
        expect(lookup).toHaveBeenCalledWith('github/actions/shared-name.ts');
    });

    it.each([{}, { type: 'tool' as const }])('returns native tool code when the tool hides a legacy action (query %o)', async (query) => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const config = await seeders.createConfigSeed(env, 'github', 'github');
        await insertSyncConfig({ environment_id: env.id, nango_config_id: config.id!, sync_name: 'native', type: 'action' });
        await insertNativeTool({ environmentId: env.id, name: 'native' });
        const lookup = mockLocalSource('export default nativeTool;');

        const res = await api.fetch(endpoint, {
            method: 'GET',
            token: apiKey.secret,
            params: { uniqueKey: 'github', name: 'native' },
            query
        });

        expect(res.res.status).toBe(200);
        expect(res.json).toEqual({ type: 'tool', code: 'export default nativeTool;' });
        expect(lookup).toHaveBeenCalledWith('github/functions/native.ts');
    });

    it.each([{}, { type: 'tool' as const }])('returns remote native tool source (query %o)', async (query) => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');
        const artifactPath = `dev/account/${env.account_id}/environment/${env.id}/config/github/functions/get_issue/test`;
        await insertNativeTool({ environmentId: env.id, name: 'get_issue', fileLocation: `${artifactPath}.js` });
        const getFile = vi.spyOn(remoteFileService, 'getFile').mockResolvedValue('export default remoteTool;');
        const localLookup = vi.spyOn(localFileService, 'checkForIntegrationSourceFile');

        const res = await api.fetch(endpoint, {
            method: 'GET',
            token: apiKey.secret,
            params: { uniqueKey: 'github', name: 'get_issue' },
            query
        });

        expect(res.res.status).toBe(200);
        expect(res.json).toEqual({ type: 'tool', code: 'export default remoteTool;' });
        expect(getFile).toHaveBeenCalledWith(`${artifactPath}.ts`);
        expect(localLookup).not.toHaveBeenCalled();
    });

    it('disambiguates with --type and returns the matching function', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const config = await seeders.createConfigSeed(env, 'github', 'github');

        await insertSyncConfig({ environment_id: env.id, nango_config_id: config.id!, sync_name: 'shared-name', type: 'sync' });
        await insertSyncConfig({ environment_id: env.id, nango_config_id: config.id!, sync_name: 'shared-name', type: 'action' });

        // With --type the resolver picks the right config; the source file lookup
        // will 404 in tests (no fixture on disk), but it must NOT be 409.
        const res = await api.fetch(endpoint, {
            method: 'GET',
            token: apiKey.secret,
            params: { uniqueKey: 'github', name: 'shared-name' },
            query: { type: 'sync' }
        });

        expect(res.res.status).toBe(404);
        isError(res.json);
        expect(res.json.error.code).toBe('not_found');
        expect(res.json.error.message).toContain('Source file');
    });

    it('finds an on-event script deployed to the environment', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const config = await seeders.createConfigSeed(env, 'github', 'github');
        await insertOnEventScript({ config_id: config.id!, name: 'test-script' });

        // The source file lookup will 404 (no fixture on disk), but it must reach the file lookup —
        // i.e. NOT 404 with a 'Function ... not found' message.
        const res = await api.fetch(endpoint, {
            method: 'GET',
            token: apiKey.secret,
            params: { uniqueKey: 'github', name: 'test-script' },
            query: { type: 'on-event' }
        });

        expect(res.res.status).toBe(404);
        isError(res.json);
        expect(res.json.error.code).toBe('not_found');
        expect(res.json.error.message).toContain('Source file');
    });

    it('returns the action when an action and an on-event script share a name and no type is given', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const config = await seeders.createConfigSeed(env, 'github', 'github');

        await insertSyncConfig({ environment_id: env.id, nango_config_id: config.id!, sync_name: 'test-script', type: 'action' });
        await insertOnEventScript({ config_id: config.id!, name: 'test-script' });
        const lookup = mockLocalSource('export default testScript;');

        const res = await api.fetch(endpoint, {
            method: 'GET',
            token: apiKey.secret,
            params: { uniqueKey: 'github', name: 'test-script' },
            query: {}
        });

        expect(res.res.status).toBe(200);
        expect(res.json).toEqual({ type: 'action', code: 'export default testScript;' });
        expect(lookup).toHaveBeenCalledWith('github/actions/test-script.ts');
    });

    it('returns the catalog action when a deployed sync shares its name and no type is given', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const config = await seeders.createConfigSeed(env, 'anthropic', 'anthropic');
        await insertSyncConfig({ environment_id: env.id, nango_config_id: config.id!, sync_name: 'create-message', type: 'sync' });

        const catalogSpy = vi.spyOn(getFlags(), 'hasCatalogTools').mockResolvedValue(true);
        const getFileSpy = vi.spyOn(remoteFileService, 'getFile').mockResolvedValue('catalog source');
        try {
            const res = await api.fetch(endpoint, {
                method: 'GET',
                token: apiKey.secret,
                params: { uniqueKey: 'anthropic', name: 'create-message' },
                query: {}
            });

            expect(res.res.status).toBe(200);
            expect(res.json).toEqual({ type: 'action', code: 'catalog source' });
            expect(getFileSpy).toHaveBeenCalledWith('templates-zero/anthropic/actions/create-message.ts');

            const syncOnly = await api.fetch(endpoint, {
                method: 'GET',
                token: apiKey.secret,
                params: { uniqueKey: 'anthropic', name: 'create-message' },
                query: { type: 'sync' }
            });
            expect(syncOnly.res.status).toBe(404);
            isError(syncOnly.json);
            expect(syncOnly.json.error.code).toBe('not_found');
            expect(syncOnly.json.error.message).toContain('Source file');
        } finally {
            catalogSpy.mockRestore();
        }
    });
});
