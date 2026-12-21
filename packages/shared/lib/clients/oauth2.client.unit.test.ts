import http from 'node:http';

import Boom from '@hapi/boom';
import { AuthorizationCode } from 'simple-oauth2';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { logContextGetter } from '@nangohq/logs';

import { envs } from '../env.js';
import { assertSafeOAuthUrl, getOAuthSafeHttpAgents } from '../services/proxy/outbound-policy.js';
import { getFreshOAuth2Credentials, getSimpleOAuth2ClientConfig } from './oauth2.client.js';

import type { Config as ProviderConfig } from '../models/index.js';
import type * as OutboundPolicyModule from '../services/proxy/outbound-policy.js';
import type { BufferTransport } from '@nangohq/logs';
import type { DBConnectionDecrypted, ProviderOAuth2 } from '@nangohq/types';
import type { AddressInfo } from 'node:net';
import type { AccessToken } from 'simple-oauth2';

// OAuth2 token calls run through simple-oauth2 wired with the OAuth-safe agents and gated by
// `assertSafeOAuthUrl`. Neutralise the egress policy so a loopback test server is reachable (loopback is
// always blocked by the real policy) while keeping the getOAuthSafeHttpAgents() wiring intact and asserting
// the URL guard runs. The mock returns the SAME agent instances on every call so identity checks hold.
vi.mock('../services/proxy/outbound-policy.js', async (importOriginal) => {
    const actual = await importOriginal<typeof OutboundPolicyModule>();
    const nodeHttp = await import('node:http');
    const nodeHttps = await import('node:https');
    const httpAgent = new nodeHttp.Agent();
    const httpsAgent = new nodeHttps.Agent();
    return {
        ...actual,
        assertSafeOAuthUrl: vi.fn((url: string) => Promise.resolve(new URL(url))),
        getOAuthSafeHttpAgents: vi.fn(() => ({ httpAgent, httpsAgent }))
    };
});

async function withServer(handler: http.RequestListener, fn: (baseUrl: string) => Promise<void>): Promise<void> {
    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
        await fn(`http://127.0.0.1:${port}`);
    } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }
}

function makeConfig(overrides: Partial<ProviderConfig> = {}): ProviderConfig {
    return {
        id: 1,
        unique_key: 'test',
        provider: 'test',
        oauth_client_id: 'client-id',
        oauth_client_secret: 'client-secret',
        oauth_scopes: '',
        environment_id: 1,
        created_at: new Date(),
        updated_at: new Date(),
        missing_fields: [],
        ...overrides
    } as ProviderConfig;
}

function makeProvider(overrides: Partial<ProviderOAuth2> = {}): ProviderOAuth2 {
    return {
        display_name: 'OAuth2 Provider',
        docs: 'https://docs.example.com',
        auth_mode: 'OAUTH2',
        ...overrides
    } as ProviderOAuth2;
}

/** Minimal token endpoint that echoes the grant type so tests can assert generation vs refresh. */
function tokenServer(tokenByGrant: Record<string, Record<string, unknown>>): http.RequestListener {
    return (req, res) => {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
            const grantType = new URLSearchParams(body).get('grant_type') ?? 'unknown';
            const token = tokenByGrant[grantType];
            if (!token) {
                res.writeHead(400, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ error: 'unsupported_grant_type', grant_type: grantType }));
                return;
            }
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify(token));
        });
    };
}

describe('getSimpleOAuth2ClientConfig', () => {
    it('wires the OAuth-safe agents into the simple-oauth2 http config', () => {
        const provider = makeProvider({ token_url: 'https://api.example.com/token', authorization_url: 'https://api.example.com/authorize' });
        const cfg = getSimpleOAuth2ClientConfig(makeConfig(), provider, {});

        // The http.agents come straight from getOAuthSafeHttpAgents(), so token egress is pinned by policy.
        const agents = (cfg.http as { agents: { http: unknown; https: unknown } }).agents;
        expect(agents.http).toBe(getOAuthSafeHttpAgents().httpAgent);
        expect(agents.https).toBe(getOAuthSafeHttpAgents().httpsAgent);
    });

    it('passes a secret without line breaks unchanged', () => {
        const provider = makeProvider({ token_url: 'https://api.example.com/token', authorization_url: 'https://api.example.com/authorize' });
        const cfg = getSimpleOAuth2ClientConfig(makeConfig({ oauth_client_secret: 'a-secret value' }), provider, {});
        expect(cfg.client.secret).toBe('a-secret value');
    });

    // microsoft-admin-cert stores a PEM private key as the secret and signs its own client assertion.
    it('keeps a private_key_jwt secret away from simple-oauth2', () => {
        const provider = makeProvider({
            token_url: 'https://api.example.com/token',
            authorization_url: 'https://api.example.com/authorize',
            token_request_auth_method: 'private_key_jwt'
        });
        const pem = '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADAN\n-----END PRIVATE KEY-----\n';
        const cfg = getSimpleOAuth2ClientConfig(makeConfig({ oauth_client_secret: pem }), provider, {});
        expect(cfg.client.secret).toBe('');
        const authorizeUrl = new AuthorizationCode(cfg).authorizeURL({ redirect_uri: 'https://cb', state: 's' });
        expect(authorizeUrl).not.toContain('MIIEvQIBADAN');
    });

    // simple-oauth2 joins host and path with `new URL(path, host)`, which can't round-trip a path starting with `//`.
    describe('protocol-relative paths', () => {
        const salesforce = makeProvider({
            token_url: 'https://${connectionConfig.hostname}/services/oauth2/token || https://login.salesforce.com/services/oauth2/token',
            authorization_url: 'https://${connectionConfig.hostname}/services/oauth2/authorize || https://login.salesforce.com/services/oauth2/authorize'
        });

        afterEach(() => {
            envs.NANGO_URL_INTERPOLATION = 'strict';
        });

        it('rejects a whole-host value with an empty path segment', () => {
            expect(() => getSimpleOAuth2ClientConfig(makeConfig(), salesforce, { hostname: 'acme.my.salesforce.com//other.example' })).toThrow(
                'Invalid URL after interpolation'
            );
        });

        it('rejects it under NANGO_URL_INTERPOLATION=legacy too', () => {
            envs.NANGO_URL_INTERPOLATION = 'legacy';
            expect(() => getSimpleOAuth2ClientConfig(makeConfig(), salesforce, { hostname: 'acme.my.salesforce.com//other.example' })).toThrow(
                expect.objectContaining({ type: 'provider_host_not_allowed' })
            );
        });

        it('rejects a whole URL value whose path starts with //', () => {
            const zoho = makeProvider({
                token_url: 'https://accounts.zoho.${connectionConfig.extension}/oauth/v2/token || ${connectionConfig.accounts-server}/oauth/v2/token'
            });
            expect(() => getSimpleOAuth2ClientConfig(makeConfig(), zoho, { 'accounts-server': 'https://accounts.zoho.eu//other.example' })).toThrow(
                expect.objectContaining({ type: 'provider_host_not_allowed' })
            );
        });

        it('builds the authorize URL from a whole-host value that carries a scheme', () => {
            const amazon = makeProvider({
                token_url: 'https://api.amazon.com/auth/o2/token',
                authorization_url: 'https://${connectionConfig.domain}/apps/authorize/consent'
            });
            const cfg = getSimpleOAuth2ClientConfig(makeConfig(), amazon, { domain: 'https://sellercentral.amazon.com' });
            const authorizeUrl = new AuthorizationCode(cfg).authorizeURL({ redirect_uri: 'https://cb', state: 's' });
            expect(new URL(authorizeUrl).host).toBe('sellercentral.amazon.com');
            expect(new URL(authorizeUrl).pathname).toBe('/apps/authorize/consent');
        });
    });

    describe('zoho token host', () => {
        const provider = makeProvider({
            token_url: 'https://accounts.zoho.${connectionConfig.extension}/oauth/v2/token || ${connectionConfig.accounts-server}/oauth/v2/token'
        });

        it.each([
            ['Canada', { 'accounts-server': 'https://accounts.zohocloud.ca', extension: 'ca' }, 'https://accounts.zohocloud.ca'],
            ['another extension', { 'accounts-server': 'https://accounts.zoho.eu', extension: 'eu' }, 'https://accounts.zoho.eu'],
            ['a bare accounts-server code', { 'accounts-server': 'us', extension: 'com' }, 'https://accounts.zoho.com'],
            ['accounts-server without extension', { 'accounts-server': 'https://accounts.zohocloud.ca' }, 'https://accounts.zohocloud.ca']
        ])('resolves %s', (_, connectionConfig, expectedHost) => {
            const cfg = getSimpleOAuth2ClientConfig(makeConfig(), provider, connectionConfig);
            expect(cfg.auth.tokenHost).toBe(expectedHost);
            expect(cfg.auth.tokenPath).toBe('/oauth/v2/token');
        });
    });
});

describe('OAuth2 token generation and refresh', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('getToken succeeds end-to-end through the safe-agent wiring', async () => {
        await withServer(
            tokenServer({
                authorization_code: { access_token: 'generated-access-token', token_type: 'bearer', expires_in: 3600, refresh_token: 'generated-refresh-token' }
            }),
            async (baseUrl) => {
                const provider = makeProvider({ token_url: `${baseUrl}/token`, authorization_url: `${baseUrl}/authorize` });
                const cfg = getSimpleOAuth2ClientConfig(makeConfig(), provider, {});
                const client = new AuthorizationCode(cfg);

                const token = await client.getToken({ code: 'auth-code', redirect_uri: 'https://app.example.com/callback' });

                expect(token.token['access_token']).toBe('generated-access-token');
            }
        );
    });

    it('getFreshOAuth2Credentials refreshes end-to-end and validates the token URL', async () => {
        await withServer(
            tokenServer({
                refresh_token: { access_token: 'refreshed-access-token', token_type: 'bearer', expires_in: 3600, refresh_token: 'rotated-refresh-token' }
            }),
            async (baseUrl) => {
                const provider = makeProvider({ token_url: `${baseUrl}/token` });
                const config = makeConfig();
                const connection = {
                    id: 1,
                    environment_id: 1,
                    connection_config: {},
                    credentials: {
                        type: 'OAUTH2',
                        access_token: 'stale-access-token',
                        refresh_token: 'the-refresh-token',
                        expires_at: new Date(Date.now() - 60_000)
                    }
                } as unknown as DBConnectionDecrypted;

                const buffer = logContextGetter.getBuffer({ accountId: 1 });
                const result = await getFreshOAuth2Credentials({ connection, config, provider, logCtx: buffer });

                expect(result.success).toBe(true);
                expect(result.response?.access_token).toBe('refreshed-access-token');
                expect(assertSafeOAuthUrl).toHaveBeenCalledWith(`${baseUrl}/token`);
            }
        );
    });

    it('getFreshOAuth2Credentials keeps a public client ID override across refreshes', async () => {
        const receivedClientIds: (string | null)[] = [];
        await withServer(
            (req, res) => {
                let body = '';
                req.on('data', (chunk) => (body += chunk));
                req.on('end', () => {
                    receivedClientIds.push(new URLSearchParams(body).get('client_id'));
                    res.writeHead(200, { 'content-type': 'application/json' });
                    res.end(JSON.stringify({ access_token: 'refreshed-access-token', token_type: 'bearer', expires_in: 3600, refresh_token: 'rotated' }));
                });
            },
            async (baseUrl) => {
                const provider = makeProvider({ token_url: `${baseUrl}/token`, token_request_auth_method: 'none' });
                const buffer = logContextGetter.getBuffer({ accountId: 1 });
                let credentials: Record<string, unknown> = {
                    type: 'OAUTH2',
                    access_token: 'stale-access-token',
                    refresh_token: 'the-refresh-token',
                    expires_at: new Date(Date.now() - 60_000),
                    config_override: { client_id: 'override-client-id' }
                };

                for (let i = 0; i < 2; i++) {
                    const connection = { id: 1, environment_id: 1, connection_config: {}, credentials } as unknown as DBConnectionDecrypted;
                    const result = await getFreshOAuth2Credentials({ connection, config: makeConfig(), provider, logCtx: buffer });
                    expect(result.success).toBe(true);
                    credentials = result.response as unknown as Record<string, unknown>;
                }

                expect(receivedClientIds).toEqual(['override-client-id', 'override-client-id']);
            }
        );
    });

    it.each([
        {
            description: 'interpolates connection_config placeholders in refresh_params before refreshing',
            providerOverrides: {
                refresh_params: { grant_type: 'refresh_token', resource: 'https://${connectionConfig.environmentUrl}' } as NonNullable<
                    ProviderOAuth2['refresh_params']
                >
            },
            connectionConfig: { environmentUrl: 'contoso.crm.dynamics.com' },
            paramKey: 'resource',
            expected: 'https://contoso.crm.dynamics.com'
        },
        {
            description: 'interpolates connection_config placeholders in token_params when refresh_params is absent',
            providerOverrides: {
                token_params: { context: 'stores/${connectionConfig.storeHash}' } as NonNullable<ProviderOAuth2['token_params']>
            },
            connectionConfig: { storeHash: 'abc123' },
            paramKey: 'context',
            expected: 'stores/abc123'
        }
    ])('getFreshOAuth2Credentials $description', async ({ providerOverrides, connectionConfig, paramKey, expected }) => {
        let receivedValue: string | null = null;
        await withServer(
            (req, res) => {
                let body = '';
                req.on('data', (chunk) => (body += chunk));
                req.on('end', () => {
                    receivedValue = new URLSearchParams(body).get(paramKey);
                    res.writeHead(200, { 'content-type': 'application/json' });
                    res.end(JSON.stringify({ access_token: 'refreshed-access-token', token_type: 'bearer', expires_in: 3600 }));
                });
            },
            async (baseUrl) => {
                const provider = makeProvider({ token_url: `${baseUrl}/token`, ...providerOverrides });
                const config = makeConfig();
                const connection = {
                    id: 1,
                    environment_id: 1,
                    connection_config: connectionConfig,
                    credentials: {
                        type: 'OAUTH2',
                        access_token: 'stale-access-token',
                        refresh_token: 'the-refresh-token',
                        expires_at: new Date(Date.now() - 60_000)
                    }
                } as unknown as DBConnectionDecrypted;

                const buffer = logContextGetter.getBuffer({ accountId: 1 });
                const result = await getFreshOAuth2Credentials({ connection, config, provider, logCtx: buffer });

                expect(result.success).toBe(true);
                expect(receivedValue).toBe(expected);
            }
        );
    });

    it('getFreshOAuth2Credentials fails without issuing the refresh when the token URL is blocked by policy', async () => {
        vi.mocked(assertSafeOAuthUrl).mockRejectedValueOnce(new Error('URL resolves to a blocked address'));
        let serverHit = false;
        await withServer(
            (_req, res) => {
                serverHit = true;
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ access_token: 'should-not-happen' }));
            },
            async (baseUrl) => {
                const provider = makeProvider({ token_url: `${baseUrl}/token` });
                const connection = {
                    id: 1,
                    environment_id: 1,
                    connection_config: {},
                    credentials: {
                        type: 'OAUTH2',
                        access_token: 'stale-access-token',
                        refresh_token: 'the-refresh-token',
                        expires_at: new Date(Date.now() - 60_000)
                    }
                } as unknown as DBConnectionDecrypted;

                const buffer = logContextGetter.getBuffer({ accountId: 1 });
                const result = await getFreshOAuth2Credentials({ connection, config: makeConfig(), provider, logCtx: buffer });

                expect(result.success).toBe(false);
                expect(result.error?.type).toBe('refresh_token_external_error');
                expect(serverHit).toBe(false);
            }
        );
    });

    it('getFreshOAuth2Credentials reports the underlying error when the Boom error carries no payload', async () => {
        // wreck throws a Boom error with `data` set to null when the token request times out or the socket dies.
        const timeout = Boom.gatewayTimeout('Client request timeout');
        const createToken = vi
            .spyOn(AuthorizationCode.prototype, 'createToken')
            .mockReturnValue({ refresh: () => Promise.reject(timeout) } as unknown as AccessToken);
        onTestFinished(() => createToken.mockRestore());

        const provider = makeProvider({ token_url: 'https://api.example.com/token' });
        const connection = {
            id: 1,
            environment_id: 1,
            connection_config: {},
            credentials: {
                type: 'OAUTH2',
                access_token: 'stale-access-token',
                refresh_token: 'the-refresh-token',
                expires_at: new Date(Date.now() - 60_000)
            }
        } as unknown as DBConnectionDecrypted;

        const buffer = logContextGetter.getBuffer({ accountId: 1 });
        const result = await getFreshOAuth2Credentials({ connection, config: makeConfig(), provider, logCtx: buffer });

        expect(result.success).toBe(false);
        expect(result.error?.type).toBe('refresh_token_external_error');
        expect(result.error?.payload).toStrictEqual({ dataMessage: 'Client request timeout' });

        const httpLog = (buffer.transport as BufferTransport).buffer.find((msg) => msg.type === 'http');
        expect(httpLog?.response?.code).toBe(504);
        expect(httpLog?.meta?.['body']).toBe('Client request timeout');
    });

    describe('when the token endpoint answers with an error', () => {
        function staleConnection(): DBConnectionDecrypted {
            return {
                id: 1,
                environment_id: 1,
                connection_config: {},
                credentials: {
                    type: 'OAUTH2',
                    access_token: 'stale-access-token',
                    refresh_token: 'the-refresh-token',
                    expires_at: new Date(Date.now() - 60_000)
                }
            } as unknown as DBConnectionDecrypted;
        }

        async function refreshAgainst(status: number, contentType: string, body: string) {
            let result: Awaited<ReturnType<typeof getFreshOAuth2Credentials>> | undefined;
            let buffer = logContextGetter.getBuffer({ accountId: 1 });
            await withServer(
                (_req, res) => {
                    res.writeHead(status, { 'content-type': contentType });
                    res.end(body);
                },
                async (baseUrl) => {
                    buffer = logContextGetter.getBuffer({ accountId: 1 });
                    result = await getFreshOAuth2Credentials({
                        connection: staleConnection(),
                        config: makeConfig(),
                        provider: makeProvider({ token_url: `${baseUrl}/token` }),
                        logCtx: buffer
                    });
                }
            );
            const httpLog = (buffer.transport as BufferTransport).buffer.find((msg) => msg.type === 'http');
            return { result, httpLog };
        }

        it("logs the provider's own status when it answers with an HTML error page, instead of wreck's 406", async () => {
            const { result, httpLog } = await refreshAgainst(502, 'text/html', '<html>Bad Gateway</html>');

            expect(result?.success).toBe(false);
            expect(result?.error?.payload).toStrictEqual({ dataMessage: 'The content-type is not JSON compatible (HTTP 502, text/html)' });
            expect(httpLog?.response).toStrictEqual({ code: 502, headers: { 'content-type': 'text/html' } });
        });

        it("still reports a JSON error's body and status as before", async () => {
            const { result, httpLog } = await refreshAgainst(400, 'application/json', JSON.stringify({ error: 'invalid_grant' }));

            expect(result?.error?.payload).toStrictEqual({ dataMessage: { error: 'invalid_grant' } });
            expect(httpLog?.response).toStrictEqual({ code: 400, headers: { 'content-type': 'application/json' } });
        });

        it("adds the provider's status when the error body is empty", async () => {
            const emptyBody = new Boom.Boom('Response Error: 502 Bad Gateway', {
                statusCode: 502,
                data: { res: { statusCode: 502, headers: { 'content-type': 'text/plain' } }, payload: Buffer.alloc(0) }
            });
            const createToken = vi
                .spyOn(AuthorizationCode.prototype, 'createToken')
                .mockReturnValue({ refresh: () => Promise.reject(emptyBody) } as unknown as AccessToken);
            onTestFinished(() => createToken.mockRestore());
            const buffer = logContextGetter.getBuffer({ accountId: 1 });

            const result = await getFreshOAuth2Credentials({
                connection: staleConnection(),
                config: makeConfig(),
                provider: makeProvider({ token_url: 'https://api.example.com/token' }),
                logCtx: buffer
            });

            expect(result.error?.payload).toStrictEqual({ dataMessage: 'Response Error: 502 Bad Gateway (HTTP 502, text/plain)' });
        });
    });
});

describe('public clients (token_request_auth_method: none)', () => {
    function captureBody(onBody: (body: URLSearchParams) => void): http.RequestListener {
        return (req, res) => {
            let body = '';
            req.on('data', (chunk) => (body += chunk));
            req.on('end', () => {
                onBody(new URLSearchParams(body));
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ access_token: 'new-access-token', token_type: 'bearer', expires_in: 3600 }));
            });
        };
    }

    function staleConnection(): DBConnectionDecrypted {
        return {
            id: 1,
            environment_id: 1,
            connection_config: {},
            credentials: { type: 'OAUTH2', access_token: 'stale', refresh_token: 'the-refresh-token', expires_at: new Date(Date.now() - 60_000) }
        } as unknown as DBConnectionDecrypted;
    }

    it('sends only client_id when exchanging the authorization code', async () => {
        let received: URLSearchParams | null = null;
        await withServer(
            captureBody((body) => (received = body)),
            async (baseUrl) => {
                const provider = makeProvider({ token_url: `${baseUrl}/token`, token_request_auth_method: 'none' });
                const client = new AuthorizationCode(getSimpleOAuth2ClientConfig(makeConfig({ oauth_client_secret: '' }), provider, {}));
                await client.getToken({ code: 'the-code', redirect_uri: 'https://cb' });

                expect(received?.getAll('client_id')).toEqual(['client-id']);
                expect(received?.has('client_secret')).toBe(false);
                expect(received?.get('code')).toBe('the-code');
            }
        );
    });

    it('sends only client_id when refreshing', async () => {
        let received: URLSearchParams | null = null;
        await withServer(
            captureBody((body) => (received = body)),
            async (baseUrl) => {
                const provider = makeProvider({ token_url: `${baseUrl}/token`, token_request_auth_method: 'none' });
                const result = await getFreshOAuth2Credentials({
                    connection: staleConnection(),
                    config: makeConfig({ oauth_client_secret: '' }),
                    provider,
                    logCtx: logContextGetter.getBuffer({ accountId: 1 })
                });

                expect(result.success).toBe(true);
                expect(received?.getAll('client_id')).toEqual(['client-id']);
                expect(received?.has('client_secret')).toBe(false);
                expect(received?.get('refresh_token')).toBe('the-refresh-token');
            }
        );
    });

    it.each([
        { description: 'a configured secret', clientSecret: 'client-secret' },
        { description: 'an empty secret', clientSecret: '' }
    ])('still sends $description as client_secret when the provider does not opt in', async ({ clientSecret }) => {
        let received: URLSearchParams | null = null;
        await withServer(
            captureBody((body) => (received = body)),
            async (baseUrl) => {
                const provider = makeProvider({ token_url: `${baseUrl}/token` });
                await getFreshOAuth2Credentials({
                    connection: staleConnection(),
                    config: makeConfig({ oauth_client_secret: clientSecret }),
                    provider,
                    logCtx: logContextGetter.getBuffer({ accountId: 1 })
                });

                expect(received?.get('client_id')).toBe('client-id');
                expect(received?.get('client_secret')).toBe(clientSecret);
            }
        );
    });
});
