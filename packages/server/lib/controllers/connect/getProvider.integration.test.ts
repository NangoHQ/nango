import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { seeders } from '@nangohq/shared';

import { getConnectSessionToken, isError, isSuccess, runServer, shouldBeProtected } from '../../utils/tests.js';

const route = '/connect/providers/:provider';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    it('should be protected', async () => {
        const res = await api.fetch(route, { method: 'GET', params: { provider: 'hubspot' } });

        shouldBeProtected(res);
    });

    it('should refuse a secret key', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'hubspot' } });

        isError(res.json);
        expect(res.json.error.code).toBe('invalid_connect_session_token_format');
        expect(res.res.status).toBe(401);
    });

    it('should get one with a connect session token', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const token = await getConnectSessionToken(api, apiKey.secret);
        const res = await api.fetch(route, { method: 'GET', token, params: { provider: 'hubspot' } });

        isSuccess(res.json);
        expect(res.json).toMatchObject<typeof res.json>({
            data: {
                display_name: 'HubSpot',
                docs: 'https://nango.dev/docs/api-integrations/hubspot',
                logo_url: 'http://localhost:3003/images/template-logos/hubspot.svg',
                name: 'hubspot',
                auth_mode: 'OAUTH2'
            }
        });
        expect(res.res.status).toBe(200);
    });

    it('should localize with accept-language', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const token = await getConnectSessionToken(api, apiKey.secret);
        const res = await api.fetch(route, { method: 'GET', token, params: { provider: 'workday' }, headers: { 'accept-language': 'es' } });

        isSuccess(res.json);
        expect(res.json.data.connection_config?.['hostname']?.title).toBe('Nombre de host');
    });

    it('should return 404', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const token = await getConnectSessionToken(api, apiKey.secret);
        const res = await api.fetch(route, { method: 'GET', token, params: { provider: 'foobar' } });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: { code: 'not_found', message: 'Unknown provider foobar' }
        });
        expect(res.res.status).toBe(404);
    });
});
