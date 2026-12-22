import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { functionConfigService, seeders } from '@nangohq/shared';
import { listCatalogTools } from '@nangohq/shared/lib/services/catalog/actions.js';

import { isError, isSuccess, runServer, shouldBeProtected } from '../../../../utils/tests.js';

const route = '/integrations/:uniqueKey/functions';
let api: Awaited<ReturnType<typeof runServer>>;

async function seedWithScopes(scopes: string[]) {
    const seed = await seeders.seedAccountEnvAndUser();
    await db.knex('customer_keys').where('id', seed.apiKey.id).update({ scopes });
    return seed;
}

function deployedOnly<T extends { source: string }>(fns: T[]): T[] {
    return fns.filter((fn) => fn.source !== 'tools-catalog');
}

/** A provider whose catalog still publishes legacy actions, and no native tools. */
const legacyCatalogProvider = 'anthropic';

function catalogActionsNotDeployed(deployedNames: Iterable<string> = []): number {
    const deployed = new Set(deployedNames);
    return listCatalogTools(legacyCatalogProvider).filter((tool) => !deployed.has(tool.name)).length;
}

describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
        vi.spyOn(getFlags(), 'hasCatalogTools').mockResolvedValue(true);
    });
    afterAll(() => {
        vi.restoreAllMocks();
        api.server.close();
    });

    it('should be protected', async () => {
        const res = await api.fetch(route, { method: 'GET', params: { uniqueKey: 'github' }, query: {} });

        shouldBeProtected(res);
    });

    it('should reject a key lacking the list scope', async () => {
        const seed = await seedWithScopes(['environment:connections:read']);

        const res = await api.fetch(route, { method: 'GET', token: seed.apiKey.secret, params: { uniqueKey: 'github' }, query: {} });

        isError(res.json);
        expect(res.res.status).toBe(403);
        expect(res.json.error.code).toBe('forbidden');
    });

    it('should reject an env query param (env comes from the key)', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();

        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            params: { uniqueKey: 'github' },
            // @ts-expect-error env is not accepted on the public endpoint
            query: { env: 'dev' }
        });

        isError(res.json);
        expect(res.res.status).toBe(400);
        expect(res.json.error.code).toBe('invalid_query_params');
    });

    it('should 404 when the integration does not exist', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { uniqueKey: 'missing' }, query: {} });

        isError(res.json);
        expect(res.res.status).toBe(404);
        expect(res.json.error.code).toBe('not_found');
    });

    it('should list functions for the environment derived from the key', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const integration = await seeders.createConfigSeed(env, legacyCatalogProvider, legacyCatalogProvider);
        const connection = await seeders.createConnectionSeed({ env, provider: legacyCatalogProvider });

        await seeders.createSyncSeeds({
            connectionId: connection.id,
            environment_id: env.id,
            nango_config_id: integration.id!,
            sync_name: 'my-sync',
            type: 'sync'
        });
        await seeders.createSyncSeeds({
            connectionId: connection.id,
            environment_id: env.id,
            nango_config_id: integration.id!,
            sync_name: 'my-action',
            type: 'action'
        });

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { uniqueKey: legacyCatalogProvider }, query: { limit: 100 } });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.pagination).toStrictEqual({ total: catalogActionsNotDeployed(['my-action']) + 2, page: 0, limit: 100 });
        expect(res.json.data).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ name: 'create-message', type: 'action', source: 'tools-catalog', id: null, last_deployed: null })
            ])
        );
        expect(deployedOnly(res.json.data).map((f) => ({ name: f.name, type: f.type }))).toStrictEqual([
            { name: 'my-action', type: 'action' },
            { name: 'my-sync', type: 'sync' }
        ]);
    });

    it('should filter by type and search', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const integration = await seeders.createConfigSeed(env, 'github', 'github');
        const connection = await seeders.createConnectionSeed({ env, provider: 'github' });

        await seeders.createSyncSeeds({
            connectionId: connection.id,
            environment_id: env.id,
            nango_config_id: integration.id!,
            sync_name: 'fetch-issues',
            type: 'sync'
        });
        await seeders.createSyncSeeds({
            connectionId: connection.id,
            environment_id: env.id,
            nango_config_id: integration.id!,
            sync_name: 'fetch-users',
            type: 'sync'
        });

        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { uniqueKey: 'github' }, query: { type: 'sync', search: 'issue' } });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.pagination.total).toBe(1);
        expect(res.json.data[0]?.name).toBe('fetch-issues');
    });

    it('lists HTTP-triggered tools with schemas and metadata', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');
        const [tool] = (
            await functionConfigService.upsert(db.knex, [
                {
                    environmentId: env.id,
                    integrationId: 'github',
                    name: 'fetch-users',
                    version: {
                        description: 'Fetch users',
                        tags: { instructions: 'Read users', required_scopes: { all: ['read'] }, category: 'crm' },
                        file_location: 'functions/fetch-users',
                        version: 'test',
                        source: 'repo',
                        trigger: { kind: 'http' },
                        requires: { connection: true, outbound: false, invoke: false },
                        capabilities: { usesRecords: false, usesOutbound: false, usesCheckpoints: false, usesMetadata: false, usesInvoke: false },
                        limits: { concurrency: { perConnection: 'max' } },
                        input_schema_ref: '#/definitions/Input',
                        output_schema_ref: null,
                        model_schema_refs: [],
                        metadata_schema_ref: null,
                        checkpoint_schema_ref: null,
                        json_schema: { definitions: { Input: { type: 'string' } } }
                    }
                }
            ])
        ).unwrap();

        if (!tool) {
            throw new Error('Expected seeded tool function');
        }
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { uniqueKey: 'github' }, query: { type: 'tool', search: 'fetch' } });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.pagination).toEqual({ total: 1, page: 0, limit: 20 });
        expect(res.json.data).toEqual([
            expect.objectContaining({
                type: 'tool',
                uuid: tool.config.uuid,
                name: 'fetch-users',
                integration_id: 'github',
                provider: 'github',
                input_json_schema: { $ref: '#/definitions/Input', definitions: { Input: { type: 'string' } } },
                output_json_schema: null,
                meta: { instructions: 'Read users', required_scopes: { all: ['read'] }, tags: { category: 'crm' } }
            })
        ]);
    });
});
