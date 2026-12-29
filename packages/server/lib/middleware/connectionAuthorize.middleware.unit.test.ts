import { EventEmitter } from 'node:events';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { trackConnectionAuthorize } from './connectionAuthorize.middleware.js';

import type { AnalyticsEventProperties } from '@nangohq/types';

interface TrackedEvent {
    name: string;
    team: unknown;
    environment: unknown;
    eventProperties: AnalyticsEventProperties<'connections:connection_authorize'>;
}

const mocks = vi.hoisted(() => ({
    getIntegrationSummary: vi.fn(),
    getProvider: vi.fn(),
    track: vi.fn<(event: TrackedEvent) => void>()
}));

vi.mock('@nangohq/shared', () => ({
    configService: { getIntegrationSummary: mocks.getIntegrationSummary },
    getProvider: mocks.getProvider,
    productTracking: { track: mocks.track }
}));

function trackedEvent(): TrackedEvent {
    const event = mocks.track.mock.calls[0]?.[0];
    if (!event) {
        throw new Error('No event was tracked');
    }
    return event;
}

const account = { id: 1, uuid: 'account-uuid' };
const environment = { id: 2, name: 'dev' };

function fakeRes(locals: Record<string, unknown>) {
    const res = new EventEmitter() as EventEmitter & { statusCode: number; locals: Record<string, unknown>; json: (body: unknown) => unknown };
    res.statusCode = 200;
    res.locals = locals;
    res.json = (body: unknown) => body;
    return res;
}

async function respond({
    status,
    body,
    locals = { account, environment, authType: 'publicKey' },
    params = { providerConfigKey: 'my-api' }
}: {
    status: number;
    body: unknown;
    locals?: Record<string, unknown>;
    params?: Record<string, string>;
}) {
    const res = fakeRes(locals);
    const next = vi.fn();
    trackConnectionAuthorize('API_KEY')({ params } as never, res as never, next);
    expect(next).toHaveBeenCalledOnce();

    res.statusCode = status;
    res.json(body);
    res.emit('finish');
    await vi.waitFor(() => expect(mocks.track).toHaveBeenCalled());
    return trackedEvent();
}

describe('trackConnectionAuthorize', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getIntegrationSummary.mockResolvedValue({ provider: 'acme', display_name: null });
        mocks.getProvider.mockReturnValue({ auth_mode: 'API_KEY', proxy: { verification: { method: 'GET', endpoints: ['/me'] } } });
    });

    it('records a successful connection', async () => {
        const event = await respond({ status: 200, body: { connectionId: 'c', providerConfigKey: 'my-api' } });

        expect(event).toMatchObject({
            name: 'connections:connection_authorize',
            team: account,
            environment,
            eventProperties: {
                is_success: true,
                provider: 'acme',
                auth_mode: 'API_KEY',
                http_status: 200,
                is_connect_session: false,
                verification_method: 'endpoint'
            }
        });
        expect(event.eventProperties).not.toHaveProperty('error_code');
    });

    it('records an early-return failure with the error code the handler answered', async () => {
        const event = await respond({ status: 400, body: { error: { code: 'connection_test_failed', message: 'nope' } } });

        expect(event.eventProperties).toMatchObject({ is_success: false, error_code: 'connection_test_failed', http_status: 400 });
    });

    it('tells a verification script from a verification endpoint', async () => {
        mocks.getProvider.mockReturnValue({ auth_mode: 'API_KEY', credentials_verification_script: 'acmeVerify' });

        const event = await respond({ status: 400, body: { error: { code: 'connection_test_failed' } } });

        expect(event.eventProperties.verification_method).toBe('script');
    });

    it('marks Connect UI attempts and reconnects', async () => {
        const event = await respond({
            status: 200,
            body: {},
            locals: { account, environment, authType: 'connectSession', connectSession: { connectionId: 42 } }
        });

        expect(event.eventProperties).toMatchObject({ is_connect_session: true, is_reconnect: true });
    });

    it('falls back to server_error for a 5xx without an error code', async () => {
        const event = await respond({ status: 500, body: 'Internal Server Error' });

        expect(event.eventProperties).toMatchObject({ is_success: false, error_code: 'server_error' });
    });

    it('still records an unknown integration, with the provider unknown', async () => {
        mocks.getIntegrationSummary.mockResolvedValue(null);

        const event = await respond({ status: 404, body: { error: { code: 'unknown_provider_config' } } });

        expect(event.eventProperties).toMatchObject({
            provider: 'unknown',
            auth_mode: 'API_KEY',
            error_code: 'unknown_provider_config',
            verification_method: 'none'
        });
    });

    it('keeps the integration when Express resets req.params before an error handler answers', async () => {
        const req = { params: { providerConfigKey: 'my-api' } as Record<string, string> };
        const res = fakeRes({ account, environment, authType: 'publicKey' });
        trackConnectionAuthorize('API_KEY')(req as never, res as never, vi.fn());
        req.params = {};
        res.statusCode = 500;
        res.json({ error: { code: 'generic_error_support' } });
        res.emit('finish');
        await vi.waitFor(() => expect(mocks.track).toHaveBeenCalled());

        expect(mocks.getIntegrationSummary).toHaveBeenCalledWith(environment.id, 'my-api');
        expect(trackedEvent().eventProperties).toMatchObject({ provider: 'acme', error_code: 'generic_error_support' });
    });

    it('drops an error code that is not code-like, as it can hold caller data', async () => {
        const event = await respond({
            status: 500,
            body: { error: { code: 'unhandled_Missing Connection Config param(s) in token URL. Provided Connection Config: {"subdomain":"acme"}' } }
        });

        expect(event.eventProperties).toMatchObject({ is_success: false, error_code: 'server_error' });
    });

    it('leaves out is_reconnect outside a connect session, as it cannot tell', async () => {
        const event = await respond({ status: 200, body: {} });

        expect(event.eventProperties.is_connect_session).toBe(false);
        expect(event.eventProperties).not.toHaveProperty('is_reconnect');
    });

    it.each(['TBA', 'BILL', 'AWS_SIGV4', 'NONE', 'CUSTOM', 'INSTALL_PLUGIN', 'MCP_OAUTH2_GENERIC', 'APP'])(
        'records nothing for a %s provider, an auth mode the pipeline does not add',
        async (authMode) => {
            mocks.getProvider.mockReturnValue({ auth_mode: authMode });
            const res = fakeRes({ account, environment, authType: 'publicKey' });
            trackConnectionAuthorize('API_KEY')({ params: { providerConfigKey: 'my-api' } } as never, res as never, vi.fn());
            res.statusCode = 200;
            res.json({});
            res.emit('finish');
            await new Promise((resolve) => setTimeout(resolve, 10));

            expect(mocks.track).not.toHaveBeenCalled();
        }
    );

    it('records nothing when the request has no account', async () => {
        const res = fakeRes({});
        trackConnectionAuthorize('API_KEY')({ params: {} } as never, res as never, vi.fn());
        res.statusCode = 401;
        res.json({ error: { code: 'unauthorized' } });
        res.emit('finish');
        await new Promise((resolve) => setTimeout(resolve, 10));

        expect(mocks.track).not.toHaveBeenCalled();
    });

    describe('OAuth', () => {
        const oauthAttempt = { account, environment, providerConfigKey: 'my-oauth', authMode: 'OAUTH2', isConnectSession: true };

        beforeEach(() => {
            mocks.getIntegrationSummary.mockResolvedValue({ provider: 'acme-oauth', display_name: null });
            mocks.getProvider.mockReturnValue({ auth_mode: 'OAUTH2' });
        });

        function callback(locals: Record<string, unknown>, status = 200) {
            const res = fakeRes({});
            trackConnectionAuthorize('OAUTH2')({ params: {} } as never, res as never, vi.fn());
            Object.assign(res.locals, locals);
            res.statusCode = status;
            res.emit('finish');
        }

        it('records a successful callback for the account the session belongs to', async () => {
            callback({ oauthAttempt, authOutcome: { isSuccess: true } });
            await vi.waitFor(() => expect(mocks.track).toHaveBeenCalled());

            const event = trackedEvent();
            expect(mocks.getIntegrationSummary).toHaveBeenCalledWith(environment.id, 'my-oauth');
            expect(event).toMatchObject({
                team: account,
                environment,
                eventProperties: { is_success: true, provider: 'acme-oauth', auth_mode: 'OAUTH2', is_connect_session: true, verification_method: 'none' }
            });
            expect(event.eventProperties).not.toHaveProperty('is_reconnect');
        });

        it('records a failed callback with the error type the publisher reported', async () => {
            callback({ oauthAttempt, authOutcome: { isSuccess: false, errorCode: 'token_error' } });
            await vi.waitFor(() => expect(mocks.track).toHaveBeenCalled());

            expect(trackedEvent().eventProperties).toMatchObject({ is_success: false, error_code: 'token_error' });
        });

        it('falls back to the JSON error a callback answered', async () => {
            const res = fakeRes({});
            trackConnectionAuthorize('OAUTH2')({ params: {} } as never, res as never, vi.fn());
            res.locals['oauthAttempt'] = oauthAttempt;
            res.statusCode = 400;
            res.json({ error: { code: 'wrong_auth_mode' } });
            res.emit('finish');
            await vi.waitFor(() => expect(mocks.track).toHaveBeenCalled());

            expect(trackedEvent().eventProperties).toMatchObject({ is_success: false, error_code: 'wrong_auth_mode' });
        });

        it('records nothing when the flow redirects to the provider', async () => {
            const res = fakeRes({ account, environment, authType: 'connectSession', connectSession: {} });
            trackConnectionAuthorize('OAUTH2')({ params: { providerConfigKey: 'my-oauth' } } as never, res as never, vi.fn());
            res.statusCode = 302;
            res.emit('finish');
            await new Promise((resolve) => setTimeout(resolve, 10));

            expect(mocks.track).not.toHaveBeenCalled();
        });

        it('records nothing for a callback whose session was never found', async () => {
            callback({ authOutcome: { isSuccess: false, errorCode: 'invalid_oauth_state' } });
            await new Promise((resolve) => setTimeout(resolve, 10));

            expect(mocks.track).not.toHaveBeenCalled();
        });
    });
});
