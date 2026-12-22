import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { catalogStore, getSyncConfigRaw, remoteFileService, seeders } from '@nangohq/shared';

import db from '../../../../../../database/lib/index.js';
import flowService from '../../../../services/flow.service.js';
import { isError, isSuccess, runServer, shouldBeProtected } from '../../../../utils/tests.js';

let api: Awaited<ReturnType<typeof runServer>>;

const endpoint = '/api/v1/flows/pre-built/deploy';

describe(`POST ${endpoint}`, () => {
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
        const res = await api.fetch(endpoint, {
            method: 'POST',
            query: { env: 'dev' },
            body: { providerConfigKey: 'github', scriptName: 'test', type: 'sync' }
        });

        shouldBeProtected(res);
    });

    it('should fail if no template exists for this provider and script name', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');
        const res = await api.fetch(endpoint, {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { providerConfigKey: 'github', scriptName: 'test', type: 'sync' }
        });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: { code: 'invalid_body', message: 'No template exists for this provider and script name' }
        });
    });

    it('fails to deploy an action when the account has no active legacy actions', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');
        const template = vi.spyOn(flowService, 'getFlowByIntegrationAndName').mockReturnValue(seeders.getTestStdSyncConfig({ type: 'action' }));
        try {
            const res = await api.fetch(endpoint, {
                method: 'POST',
                query: { env: 'dev' },
                token: apiKey.secret,
                body: { providerConfigKey: 'github', scriptName: 'legacy', type: 'action' }
            });
            expect(res.res.status).toBe(403);
            expect(res.json).toEqual({ error: { code: 'legacy_actions_deprecated', message: 'Actions are deprecated. Use createTool instead.' } });
            expect(await db.knex('_nango_sync_configs').where({ environment_id: env.id })).toHaveLength(0);
        } finally {
            template.mockRestore();
        }
    });

    it('should deploy a template', async () => {
        const copy = vi.spyOn(remoteFileService, 'copy').mockResolvedValue('_LOCAL_FILE_');
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const integration = await seeders.createConfigSeed(env, 'airtable', 'airtable');
        const res = await api.fetch(endpoint, {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { providerConfigKey: 'airtable', scriptName: 'sync-table-schemas', type: 'sync' }
        });

        isSuccess(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({ data: { id: expect.any(Number) } });

        const template = flowService.getFlowByIntegrationAndName({ provider: 'airtable', type: 'sync', scriptName: 'sync-table-schemas' });
        if (!template) {
            throw new Error('Expected Airtable sync-table-schemas template to exist');
        }

        const sync = await getSyncConfigRaw({ environmentId: env.id, config_id: integration.id!, name: 'sync-table-schemas', isAction: false });
        expect(sync).toMatchObject({
            sync_name: 'sync-table-schemas',
            type: 'sync',
            models: template.returns,
            active: true,
            attributes: {},
            auto_start: template.auto_start,
            created_at: expect.any(Date),
            deleted: false,
            deleted_at: null,
            enabled: true,
            environment_id: env.id,
            file_location: '_LOCAL_FILE_',
            id: expect.any(Number),
            input: template.input || null,
            source: 'catalog',
            metadata: {
                description: template.description,
                scopes: template.scopes
            },
            model_schema: null,
            models_json_schema: template.json_schema,
            nango_config_id: integration.id!,
            runs: template.runs,
            sdk_version: template.sdk_version,
            features: template.features,
            sync_type: template.sync_type,
            track_deletes: template.track_deletes,
            updated_at: expect.any(Date),
            version: template.version,
            webhook_subscriptions: null
        });

        // Copies the versioned files from the sync's catalog entry.
        const location = catalogStore.getEntry('airtable')?.syncs.find((sync) => sync.name === 'sync-table-schemas')?.location;
        expect(location?.js).toMatch(/^templates-zero\/airtable\/syncs\/sync-table-schemas\/[0-9a-f]{64}\.cjs$/);
        expect(copy.mock.calls.map(([args]) => args.sourcePath)).toStrictEqual([location?.js, location?.ts]);
    });

    it("should say which file couldn't be copied from the templates bucket", async () => {
        vi.spyOn(remoteFileService, 'copy').mockResolvedValue(null);
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'airtable', 'airtable');
        const res = await api.fetch(endpoint, {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { providerConfigKey: 'airtable', scriptName: 'sync-table-schemas', type: 'sync' }
        });

        const location = catalogStore.getEntry('airtable')?.syncs.find((sync) => sync.name === 'sync-table-schemas')?.location;
        expect(res.res.status).toBe(503);
        expect(res.json).toStrictEqual({
            error: {
                code: 'template_files_unavailable',
                message: `Couldn't copy ${location?.js} from the templates bucket. On a self-managed instance, install the integration catalog that matches this version of Nango: https://nango.dev/docs/guides/platform/self-hosting/install-integration-catalog`
            }
        });
        expect(await db.knex('_nango_sync_configs').where({ environment_id: env.id })).toHaveLength(0);
    });

    it("should deploy an alias's template from its target's files", async () => {
        const copy = vi.spyOn(remoteFileService, 'copy').mockResolvedValue('_LOCAL_FILE_');
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'airtable-pat', 'airtable-pat');
        const res = await api.fetch(endpoint, {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { providerConfigKey: 'airtable-pat', scriptName: 'sync-table-schemas', type: 'sync' }
        });

        isSuccess(res.json);
        const location = catalogStore.getEntry('airtable')?.syncs.find((sync) => sync.name === 'sync-table-schemas')?.location;
        expect(copy.mock.calls.map(([args]) => args.sourcePath)).toStrictEqual([location?.js, location?.ts]);
    });
});
