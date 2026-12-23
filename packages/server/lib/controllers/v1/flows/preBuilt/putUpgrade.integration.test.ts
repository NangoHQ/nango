import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { catalogStore, remoteFileService, seeders } from '@nangohq/shared';

import flowService from '../../../../services/flow.service.js';
import { isSuccess, runServer, shouldBeProtected } from '../../../../utils/tests.js';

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
            body: { id: 1, provider: 'github', scriptName: 'issues', type: 'sync', upgradeVersion: '1.0.0', lastDeployed: '', providerConfigKey: 'github' }
        });

        shouldBeProtected(res);
    });

    it("copies the sync's versioned files from its catalog entry", async () => {
        const copy = vi.spyOn(remoteFileService, 'copy').mockResolvedValue('_LOCAL_FILE_');
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');
        const deployed = await api.fetch('/api/v1/flows/pre-built/deploy', {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { providerConfigKey: 'github', scriptName: 'issues', type: 'sync' }
        });
        isSuccess(deployed.json);
        copy.mockClear();

        const template = flowService.getFlowByIntegrationAndName({ provider: 'github', type: 'sync', scriptName: 'issues' });
        if (!template?.version) {
            throw new Error('Expected GitHub issues template to exist');
        }
        const res = await api.fetch(endpoint, {
            method: 'PUT',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: {
                id: deployed.json.data.id,
                provider: 'github',
                scriptName: 'issues',
                type: 'sync',
                upgradeVersion: template.version,
                lastDeployed: new Date().toISOString(),
                providerConfigKey: 'github'
            }
        });

        isSuccess(res.json);
        expect(res.json).toStrictEqual({ success: true });
        const location = catalogStore.getEntry('github')?.syncs.find((sync) => sync.name === 'issues')?.location;
        expect(location?.js).toMatch(/^templates-zero\/github\/syncs\/issues\/[0-9a-f]{64}\.cjs$/);
        expect(copy.mock.calls.map(([args]) => args.sourcePath)).toStrictEqual([location?.js, location?.ts]);
    });
});
