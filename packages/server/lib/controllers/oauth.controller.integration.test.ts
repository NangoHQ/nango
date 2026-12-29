import simpleOauth2 from 'simple-oauth2';
import { v1 as uuidv1, version as uuidVersion } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { connectionService, productTracking, seeders, sharedCredentialsService } from '@nangohq/shared';

import { isSuccess, runServer } from '../utils/tests.js';

let api: Awaited<ReturnType<typeof runServer>>;

describe('POST /oauth2/auth/:providerConfigKey', () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });
    afterAll(() => {
        api.server.close();
    });

    it('returns a resource capped error when creating an OAuth2 client credentials connection at the cap', async () => {
        const { env, apiKey, plan } = await seeders.seedAccountEnvAndUser();
        const config = await seeders.createConfigSeed(env, 'oauth2-client-credentials', '8x8');
        const session = await api.fetch('/connect/sessions', {
            method: 'POST',
            token: apiKey.secret,
            body: { end_user: { id: 'capped-oauth2-cc-user', email: 'capped-oauth2-cc@example.com' } }
        });
        isSuccess(session.json);

        vi.spyOn(connectionService, 'getOauthClientCredentials').mockResolvedValue({
            success: true,
            error: null,
            response: {
                type: 'OAUTH2_CC',
                token: 'token',
                client_id: 'client-id',
                client_secret: 'client-secret',
                raw: {}
            }
        });
        await db.knex('plans').where({ id: plan.id }).update({ connections_max: 0 });

        const url = new URL(`/oauth2/auth/${config.unique_key}`, api.url);
        url.searchParams.set('connect_session_token', session.json.data.token);
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ client_id: 'client-id', client_secret: 'client-secret' })
        });
        const body = (await res.json()) as { error: { code: string; message: string } };

        expect(res.status).toBe(400);
        expect(body).toStrictEqual<typeof body>({
            error: {
                code: 'resource_capped',
                message: 'Reached maximum number of allowed connections. Upgrade your plan to get rid of connection limits.'
            }
        });
    });
});

describe('GET /oauth/connect/:providerConfigKey connection params', () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    async function startOAuth(providerName: string, params: Record<string, string>, { managed }: { managed: boolean }) {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const config = await seeders.createConfigSeed(env, `${providerName}-params`, providerName, {
            oauth_client_id: 'client-id',
            oauth_client_secret: 'client-secret'
        });
        if (managed) {
            const sharedCredentials = await sharedCredentialsService.createSharedCredentials({
                name: providerName,
                client_id: 'nango-client-id',
                client_secret: 'nango-client-secret',
                scopes: ''
            });
            if (sharedCredentials.isErr()) {
                throw sharedCredentials.error;
            }
            await db.knex('_nango_configs').where({ id: config.id }).update({ shared_credentials_id: sharedCredentials.value });
        }

        const session = await api.fetch('/connect/sessions', {
            method: 'POST',
            token: apiKey.secret,
            body: { end_user: { id: 'params-user', email: 'params-user@example.com' } }
        });
        isSuccess(session.json);

        const url = new URL(`/oauth/connect/${config.unique_key}`, api.url);
        url.searchParams.set('connect_session_token', session.json.data.token);
        for (const [key, value] of Object.entries(params)) {
            url.searchParams.set(`params[${key}]`, value);
        }
        return await fetch(url, { redirect: 'manual' });
    }

    describe('Nango-managed credentials', () => {
        it.each(['evil.example', 'evil.example/', 'evil.example?', 'evil.example#'])(
            'never redirects a Typeform authorization to authHost %s',
            async (authHost) => {
                const res = await startOAuth('typeform', { authHost }, { managed: true });

                expect(res.headers.get('location') ?? '').not.toContain('evil.example');
                expect(res.status).not.toBe(302);
            }
        );

        it('never redirects a Salesforce authorization to an outside hostname', async () => {
            const res = await startOAuth('salesforce-sandbox', { hostname: 'evil.example' }, { managed: true });

            expect(res.headers.get('location') ?? '').not.toContain('evil.example');
            expect(res.status).not.toBe(302);
        });

        it('redirects a Typeform authorization to the EU host', async () => {
            const res = await startOAuth('typeform', { authHost: 'api.typeform.eu' }, { managed: true });

            expect(res.status).toBe(302);
            expect(res.headers.get('location')).toMatch(/^https:\/\/api\.typeform\.eu\/oauth\/authorize\?/);
            expect(res.headers.get('location')).toContain('client_id=nango-client-id');
        });

        it('redirects a Salesforce authorization to a My Domain host', async () => {
            const res = await startOAuth('salesforce', { hostname: 'acme.my.salesforce.com' }, { managed: true });

            expect(res.status).toBe(302);
            expect(res.headers.get('location')).toMatch(/^https:\/\/acme\.my\.salesforce\.com\/services\/oauth2\/authorize\?/);
        });
    });

    describe('customer-managed credentials', () => {
        it('never redirects a Salesforce authorization to an outside hostname', async () => {
            const res = await startOAuth('salesforce', { hostname: 'evil.example' }, { managed: false });

            expect(res.headers.get('location') ?? '').not.toContain('evil.example');
            expect(res.status).not.toBe(302);
        });

        it('redirects a Salesforce authorization to a My Domain host', async () => {
            const res = await startOAuth('salesforce', { hostname: 'acme.my.salesforce.com' }, { managed: false });

            expect(res.status).toBe(302);
            expect(res.headers.get('location')).toMatch(/^https:\/\/acme\.my\.salesforce\.com\/services\/oauth2\/authorize\?/);
        });

        it('keeps redirecting a self-hosted provider to its own host', async () => {
            const res = await startOAuth('canvas-lms', { hostname: 'canvas.acme.example' }, { managed: false });

            expect(res.status).toBe(302);
            expect(res.headers.get('location')).toMatch(/^https:\/\/canvas\.acme\.example\/login\/oauth2\/auth\?/);
        });

        it('still cannot break out of a subdomain template', async () => {
            const res = await startOAuth('zendesk', { subdomain: 'evil.example/' }, { managed: false });

            expect(res.headers.get('location') ?? '').not.toContain('evil.example/');
            expect(res.status).not.toBe(302);
        });
    });
});

async function startFlow() {
    const { env, apiKey } = await seeders.seedAccountEnvAndUser();
    const config = await seeders.createConfigSeed(env, 'asana-authorize', 'asana', { oauth_client_id: 'client-id', oauth_client_secret: 'client-secret' });
    const session = await api.fetch('/connect/sessions', { method: 'POST', token: apiKey.secret, body: { end_user: { id: 'authorize-user' } } });
    isSuccess(session.json);

    const url = new URL(`/oauth/connect/${config.unique_key}`, api.url);
    url.searchParams.set('connect_session_token', session.json.data.token);
    const res = await fetch(url, { redirect: 'manual' });
    expect(res.status).toBe(302);

    const state = new URL(res.headers.get('location')!).searchParams.get('state');
    expect(state).toBeTruthy();
    return { state: state!, env };
}

describe('connections:connection_authorize for OAuth', () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    function authorizeEvents(track: { mock: { calls: unknown[][] } }) {
        return track.mock.calls
            .map(([event]) => event as { name: string; eventProperties: Record<string, unknown> })
            .filter((event) => event.name === 'connections:connection_authorize');
    }

    it('counts a completed OAuth callback as a success, and the redirect to the provider as nothing', async () => {
        const track = vi.spyOn(productTracking, 'track');
        const { state } = await startFlow();
        expect(authorizeEvents(track)).toHaveLength(0);

        vi.spyOn(simpleOauth2.AuthorizationCode.prototype, 'getToken').mockResolvedValue({
            token: { access_token: 'access', refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600 }
        } as never);

        const callback = await fetch(new URL(`/oauth/callback?state=${state}&code=the-code`, api.url));
        expect(callback.status).toBe(200);

        await vi.waitFor(() => expect(authorizeEvents(track)).toHaveLength(1));
        expect(authorizeEvents(track)[0]?.eventProperties).toMatchObject({
            is_success: true,
            provider: 'asana',
            auth_mode: 'OAUTH2',
            is_connect_session: true,
            verification_method: 'none'
        });
    });

    it('counts a callback the user denied as a failure, with the error type', async () => {
        const track = vi.spyOn(productTracking, 'track');
        const { state } = await startFlow();

        await fetch(new URL(`/oauth/callback?state=${state}&error=access_denied`, api.url));

        await vi.waitFor(() => expect(authorizeEvents(track)).toHaveLength(1));
        expect(authorizeEvents(track)[0]?.eventProperties).toMatchObject({
            is_success: false,
            error_code: 'callback_err',
            provider: 'asana',
            auth_mode: 'OAUTH2'
        });
    });
});

describe('OAuth state', () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('is a random v4 uuid', async () => {
        const { state } = await startFlow();

        expect(uuidVersion(state)).toBe(4);
    });

    it('still completes a session created with a v1 uuid', async () => {
        const { state, env } = await startFlow();
        const legacyState = uuidv1();
        await db.knex('_nango_oauth_sessions').where({ id: state }).update({ id: legacyState });

        vi.spyOn(simpleOauth2.AuthorizationCode.prototype, 'getToken').mockResolvedValue({
            token: { access_token: 'access', refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600 }
        } as never);

        const callback = await fetch(new URL(`/oauth/callback?state=${legacyState}&code=the-code`, api.url));
        expect(callback.status).toBe(200);

        expect(await connectionService.countConnections({ environmentId: env.id, providerConfigKey: 'asana-authorize' })).toBe(1);
        expect(await db.knex('_nango_oauth_sessions').where({ id: legacyState }).first()).toBeUndefined();
    });
});
