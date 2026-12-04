import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { remoteFileService, seeders } from '@nangohq/shared';

import flowService from '../../../../services/flow.service.js';
import { isSuccess, runServer, setCatalogSyncLocation, shouldBeProtected } from '../../../../utils/tests.js';

let api: Awaited<ReturnType<typeof runServer>>;

const endpoint = '/api/v1/flows/pre-built/upgrade';

describe(`PUT ${endpoint}`, () => {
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
            method: 'PUT',
            query: { env: 'dev' },
            body: { id: 1, provider: 'airtable', scriptName: 'tables', type: 'sync', upgradeVersion: '1.0.0', lastDeployed: '', providerConfigKey: 'airtable' }
        });

        shouldBeProtected(res);
    });

    it.each([
        ['their location in the catalog', { js: 'templates-zero/airtable/syncs/tables/a1b2c3.cjs', ts: 'templates-zero/airtable/syncs/tables/a1b2c3.ts' }],
        ['the provider folder when the catalog has no location', undefined]
    ])('copies the sync files from %s', async (_, location) => {
        setCatalogSyncLocation('airtable', 'tables', location);
        const copy = vi.spyOn(remoteFileService, 'copy').mockResolvedValue('_LOCAL_FILE_');
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'airtable', 'airtable');
        const deployed = await api.fetch('/api/v1/flows/pre-built/deploy', {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { providerConfigKey: 'airtable', scriptName: 'tables', type: 'sync' }
        });
        isSuccess(deployed.json);
        copy.mockClear();

        const template = flowService.getFlowByIntegrationAndName({ provider: 'airtable', type: 'sync', scriptName: 'tables' });
        if (!template?.version) {
            throw new Error('Expected Airtable tables template to exist');
        }
        const res = await api.fetch(endpoint, {
            method: 'PUT',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: {
                id: deployed.json.data.id,
                provider: 'airtable',
                scriptName: 'tables',
                type: 'sync',
                upgradeVersion: template.version,
                lastDeployed: new Date().toISOString(),
                providerConfigKey: 'airtable'
            }
        });

        isSuccess(res.json);
        expect(res.json).toStrictEqual({ success: true });
        expect(copy.mock.calls.map(([args]) => args.sourcePath)).toStrictEqual(
            location ? [location.js, location.ts] : ['templates-zero/airtable/build/airtable_syncs_tables.cjs', 'templates-zero/airtable/syncs/tables.ts']
        );
    });
});
