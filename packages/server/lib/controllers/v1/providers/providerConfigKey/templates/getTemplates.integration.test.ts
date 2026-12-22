import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { seeders } from '@nangohq/shared';

import { isSuccess, runServer, shouldBeProtected, shouldRequireQueryEnv } from '../../../../../utils/tests.js';

const route = '/api/v1/providers/:providerConfigKey/templates';
let api: Awaited<ReturnType<typeof runServer>>;
describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    it('should be protected', async () => {
        const res = await api.fetch(route, { method: 'GET', query: { env: 'dev' }, params: { providerConfigKey: 'github' } });

        shouldBeProtected(res);
    });

    it('should enforce env query params', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(
            route,
            // @ts-expect-error missing query on purpose
            { method: 'GET', token: apiKey.secret, params: { providerConfigKey: 'github' } }
        );

        shouldRequireQueryEnv(res);
    });

    it('should return template functions for a known provider', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, {
            method: 'GET',
            query: { env: 'dev' },
            params: { providerConfigKey: 'anthropic' },
            token: apiKey.secret
        });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.data.length).toBeGreaterThan(0);

        const createMessage = res.json.data.find((value) => value.name === 'create-message');
        expect(createMessage).toMatchObject({
            name: 'create-message',
            type: 'action'
        });
        expect(createMessage).not.toHaveProperty('runs');
        expect(createMessage).not.toHaveProperty('auto_start');
        expect(createMessage).not.toHaveProperty('track_deletes');
        expect(createMessage).not.toHaveProperty('source');
        expect(createMessage).not.toHaveProperty('id');

        const models = res.json.data.find((value) => value.name === 'models');
        expect(models).toMatchObject({
            name: 'models',
            type: 'sync'
        });
        if (models?.type !== 'sync') throw new Error('expected models to be a sync');
        expect(models.runs).toBeDefined();
        expect(models.auto_start).toBeDefined();
        expect(models.track_deletes).toBeDefined();
    });

    it('should return an empty array for a provider with no templates', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, {
            method: 'GET',
            query: { env: 'dev' },
            params: { providerConfigKey: 'definitely-not-a-real-provider' },
            token: apiKey.secret
        });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.data).toStrictEqual([]);
    });
});
