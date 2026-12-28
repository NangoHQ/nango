import { generateKeyPairSync } from 'node:crypto';
import http from 'node:http';

import jwt from 'jsonwebtoken';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getProvider } from '@nangohq/providers';

import connectionService from './connection.service.js';
import { assertSafeOAuthUrl } from './proxy/outbound-policy.js';

import type * as OutboundPolicyModule from './proxy/outbound-policy.js';
import type { ProviderTwoStep } from '@nangohq/types';
import type { AddressInfo } from 'node:net';

// TWO_STEP token exchange runs axios through the OAuth egress policy and gates every hop with
// `assertSafeOAuthUrl`. Neutralise the policy so loopback test servers are reachable (loopback is always
// blocked by the real policy) while still exercising the multi-step flow and the URL guard.
vi.mock('./proxy/outbound-policy.js', async (importOriginal) => {
    const actual = await importOriginal<typeof OutboundPolicyModule>();
    return {
        ...actual,
        assertSafeOAuthUrl: vi.fn((url: string) => Promise.resolve(new URL(url))),
        // `proxy: false` keeps axios off any ambient HTTP(S)_PROXY so the loopback test server is reached directly.
        getOAuthAxiosRequestConfig: vi.fn(() => ({ proxy: false }))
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

describe('getTwoStepCredentials', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('completes a multi-step token exchange, threading the first response into the second call', async () => {
        const seen: Record<string, string> = {};
        await withServer(
            (req, res) => {
                let body = '';
                req.on('data', (chunk) => (body += chunk));
                req.on('end', () => {
                    seen[req.url ?? ''] = body;
                    res.writeHead(200, { 'content-type': 'application/json' });
                    if (req.url === '/step1') {
                        res.end(JSON.stringify({ code: 'code-abc' }));
                    } else {
                        res.end(JSON.stringify({ access_token: 'final-two-step-token' }));
                    }
                });
            },
            async (baseUrl) => {
                const provider: ProviderTwoStep = {
                    display_name: 'Two Step',
                    docs: 'https://docs.example.com',
                    auth_mode: 'TWO_STEP',
                    token_url: `${baseUrl}/step1`,
                    token_params: { grant: 'first' },
                    token_response: { token: 'access_token' },
                    additional_steps: [{ token_url: `${baseUrl}/step2`, token_params: { code: '${step1.code}' } }]
                };

                const result = await connectionService.getTwoStepCredentials('test-two-step', provider, {}, {}, false);

                expect(result.success).toBe(true);
                expect(result.response?.token).toBe('final-two-step-token');
                // Step 2 received the value produced by step 1.
                expect(JSON.parse(seen['/step2'] ?? '{}')).toStrictEqual({ code: 'code-abc' });
                // Both hops were validated through the egress policy.
                expect(assertSafeOAuthUrl).toHaveBeenCalledWith(`${baseUrl}/step1`);
                expect(assertSafeOAuthUrl).toHaveBeenCalledWith(`${baseUrl}/step2`);
            }
        );
    });

    it('signs netsuite-client-credentials assertions as NetSuite requires, on connect and on refresh', async () => {
        const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
        const assertions: string[] = [];
        await withServer(
            (req, res) => {
                let body = '';
                req.on('data', (chunk) => (body += chunk));
                req.on('end', () => {
                    assertions.push(new URLSearchParams(body).get('client_assertion') ?? '');
                    res.writeHead(200, { 'content-type': 'application/json' });
                    res.end(JSON.stringify({ access_token: `token-${assertions.length}`, expires_in: 3600 }));
                });
            },
            async (baseUrl) => {
                const provider = { ...(getProvider('netsuite-client-credentials') as ProviderTwoStep), token_url: `${baseUrl}/token` };
                const credentials = {
                    clientId: 'client-id',
                    certificateId: 'certificate-id',
                    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
                };
                const connectionConfig = { accountId: '1234567' };

                const connected = await connectionService.getTwoStepCredentials('netsuite', provider, credentials, connectionConfig, false);
                expect(connected.response?.token).toBe('token-1');

                // Refresh only has what was stored on the connection.
                const { token: _token, raw: _raw, type: _type, expires_at: _expiresAt, ...stored } = connected.response!;
                const refreshed = await connectionService.getTwoStepCredentials('netsuite', provider, stored, connectionConfig, true);
                expect(refreshed.response?.token).toBe('token-2');
            }
        );

        expect(assertions).toHaveLength(2);
        expect(assertions[0]).not.toBe(assertions[1]);
        for (const assertion of assertions) {
            const { header, payload } = jwt.verify(assertion, publicKey, { algorithms: ['PS256'], complete: true });
            const claims = payload as jwt.JwtPayload;
            expect(header.kid).toBe('certificate-id');
            expect(claims).toMatchObject({
                iss: 'client-id',
                scope: 'rest_webservices',
                aud: 'https://1234567.suitetalk.api.netsuite.com/services/rest/auth/oauth2/v1/token'
            });
            expect(claims.exp! - claims.iat!).toBeLessThan(3600);
        }
    });

    describe('integration_config fields', () => {
        function scopesProvider(baseUrl: string): ProviderTwoStep {
            return {
                display_name: 'Two Step',
                docs: 'https://docs.example.com',
                auth_mode: 'TWO_STEP',
                token_url: `${baseUrl}/token`,
                token_params: { scope: '${scopes}' },
                token_response: { token: 'access_token' },
                integration_config: { scopes: { type: 'string', title: 'Scopes', description: 'Scopes', optional: true, order: 1, automated: false } }
            };
        }

        // Echoes the requested scope back as the token, so each test can see which value was sent.
        function echoScope(req: http.IncomingMessage, res: http.ServerResponse) {
            let body = '';
            req.on('data', (chunk) => (body += chunk));
            req.on('end', () => {
                const scope = new URLSearchParams(body).get('scope') ?? JSON.parse(body || '{}').scope;
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ access_token: `token-for:${scope}` }));
            });
        }

        it('uses the integration value and keeps it as a fallback on a connection without its own', async () => {
            await withServer(echoScope, async (baseUrl) => {
                const result = await connectionService.getTwoStepCredentials('test', scopesProvider(baseUrl), {}, {}, false, { scopes: 'integration-scope' });

                expect(result.response?.token).toBe('token-for:integration-scope');
                expect(result.response?.['scopes']).toBe('integration-scope');
            });
        });

        it('keeps working with the fallback once the integration value is cleared', async () => {
            await withServer(echoScope, async (baseUrl) => {
                const withPreset = await connectionService.getTwoStepCredentials('test', scopesProvider(baseUrl), {}, {}, false, {
                    scopes: 'integration-scope'
                });
                const { token: _token, raw: _raw, type: _type, ...stored } = withPreset.response!;

                const cleared = await connectionService.getTwoStepCredentials('test', scopesProvider(baseUrl), stored, {}, true, { scopes: '' });

                expect(cleared.response?.token).toBe('token-for:integration-scope');
            });
        });

        it('never persists a secret integration value on the connection', async () => {
            await withServer(echoScope, async (baseUrl) => {
                const provider = scopesProvider(baseUrl);
                provider.integration_config!['scopes']!.secret = true;

                const result = await connectionService.getTwoStepCredentials('test', provider, {}, {}, false, { scopes: 'integration-scope' });

                expect(result.response?.token).toBe('token-for:integration-scope');
                expect(result.response).not.toHaveProperty('scopes');
            });
        });

        it("keeps the connection's own value while the integration value is used", async () => {
            await withServer(echoScope, async (baseUrl) => {
                const result = await connectionService.getTwoStepCredentials('test', scopesProvider(baseUrl), { scopes: 'connection-scope' }, {}, true, {
                    scopes: 'integration-scope'
                });

                expect(result.response?.token).toBe('token-for:integration-scope');
                expect(result.response?.['scopes']).toBe('connection-scope');
            });
        });

        it("falls back to the connection's own value once the integration value is cleared", async () => {
            await withServer(echoScope, async (baseUrl) => {
                const withPreset = await connectionService.getTwoStepCredentials('test', scopesProvider(baseUrl), { scopes: 'connection-scope' }, {}, true, {
                    scopes: 'integration-scope'
                });
                const { token: _token, raw: _raw, type: _type, ...stored } = withPreset.response!;

                const cleared = await connectionService.getTwoStepCredentials('test', scopesProvider(baseUrl), stored, {}, true, { scopes: '' });

                expect(cleared.response?.token).toBe('token-for:connection-scope');
                expect(cleared.response?.['scopes']).toBe('connection-scope');
            });
        });

        it('signs the integration scopes into the Google service account assertion', async () => {
            const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
            let assertion = '';
            await withServer(
                (req, res) => {
                    let body = '';
                    req.on('data', (chunk) => (body += chunk));
                    req.on('end', () => {
                        assertion = new URLSearchParams(body).get('assertion') ?? '';
                        res.writeHead(200, { 'content-type': 'application/json' });
                        res.end(JSON.stringify({ access_token: 'google-token', expires_in: 3600 }));
                    });
                },
                async (baseUrl) => {
                    const provider = { ...(getProvider('google-service-account') as ProviderTwoStep), token_url: `${baseUrl}/token` };
                    const credentials = {
                        serviceAccountEmailAddress: 'test@project.iam.gserviceaccount.com',
                        privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
                    };

                    const result = await connectionService.getTwoStepCredentials('test', provider, credentials, {}, false, {
                        scopes: 'https://www.googleapis.com/auth/drive'
                    });

                    expect(result.response?.token).toBe('google-token');
                    const payload = JSON.parse(Buffer.from(assertion.split('.')[1] ?? '', 'base64url').toString()) as Record<string, unknown>;
                    expect(payload['scope']).toBe('https://www.googleapis.com/auth/drive');
                }
            );
        });
    });

    it('refreshes against the refresh_url when a refresh token is present', async () => {
        await withServer(
            (req, res) => {
                res.writeHead(200, { 'content-type': 'application/json' });
                if (req.url === '/refresh') {
                    res.end(JSON.stringify({ access_token: 'refreshed-two-step-token', refresh_token: 'rotated-rt' }));
                } else {
                    res.end(JSON.stringify({ access_token: 'should-not-be-used' }));
                }
            },
            async (baseUrl) => {
                const provider: ProviderTwoStep = {
                    display_name: 'Two Step',
                    docs: 'https://docs.example.com',
                    auth_mode: 'TWO_STEP',
                    token_url: `${baseUrl}/token`,
                    refresh_url: `${baseUrl}/refresh`,
                    refresh_token_params: { grant_type: 'refresh_token', token: '${refresh_token}' },
                    token_response: { token: 'access_token', refresh_token: 'refresh_token' }
                };

                const result = await connectionService.getTwoStepCredentials('test-two-step', provider, { refresh_token: 'existing-rt' }, {}, true);

                expect(result.success).toBe(true);
                expect(result.response?.token).toBe('refreshed-two-step-token');
                // Refresh must hit the dedicated refresh URL, which is validated by the egress policy.
                expect(assertSafeOAuthUrl).toHaveBeenCalledWith(`${baseUrl}/refresh`);
            }
        );
    });
});
