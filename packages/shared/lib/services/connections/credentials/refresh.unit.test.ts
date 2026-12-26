import { describe, expect, it } from 'vitest';

import { getTestConnection } from '../../../seeders/connection.seeder.js';
import { REFRESH_MARGIN_MS } from '../utils.js';
import { shouldRefreshCredentials } from './refresh.js';

import type { Config } from '../../../models/index.js';
import type { ProviderOAuth2 } from '@nangohq/types';

function unsignedJwt(payload: Record<string, unknown>): string {
    const encode = (value: Record<string, unknown>) => Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.signature`;
}

describe('shouldRefreshCredentials', () => {
    describe('github-app jwt token', () => {
        const expiredJwt = unsignedJwt({ exp: Math.floor(Date.now() / 1000) - 600 });
        const freshAppCredentials = { type: 'APP' as const, access_token: 'token', raw: {}, expires_at: new Date(Date.now() + 100000000) };

        it('refreshes an expired JWT on a customer-owned app', async () => {
            const res = await shouldRefreshCredentials({
                connection: getTestConnection({ connection_config: { jwtToken: expiredJwt } }),
                credentials: freshAppCredentials,
                instantRefresh: false,
                refreshGithubAppJwtToken: true,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'github-app', shared_credentials_id: null } as Config
            });

            expect(res).toStrictEqual({ should: true, reason: 'expired_jwt_token' });
        });

        it('ignores a stored JWT on the Nango-managed app, which no longer issues one', async () => {
            const res = await shouldRefreshCredentials({
                connection: getTestConnection({ connection_config: { jwtToken: expiredJwt } }),
                credentials: freshAppCredentials,
                instantRefresh: false,
                refreshGithubAppJwtToken: true,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'github-app', shared_credentials_id: 736 } as Config
            });

            expect(res.reason).not.toBe('expired_jwt_token');
        });

        it('refreshes an expired JWT on the Nango-managed app when the connection overrides the app', async () => {
            const res = await shouldRefreshCredentials({
                connection: getTestConnection({ connection_config: { jwtToken: expiredJwt } }),
                credentials: { ...freshAppCredentials, config_override: { private_key: 'key', webhook_secret: 'secret' } },
                instantRefresh: false,
                refreshGithubAppJwtToken: true,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'github-app', shared_credentials_id: 736 } as Config
            });

            expect(res).toStrictEqual({ should: true, reason: 'expired_jwt_token' });
        });
    });

    describe('facebook', () => {
        it('should return true if facebook and instant refresh', async () => {
            const connection = getTestConnection();
            const res = await shouldRefreshCredentials({
                connection,
                credentials: { type: 'OAUTH2', access_token: '', raw: {}, expires_at: new Date(Date.now() + 10000) },
                instantRefresh: true,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'facebook' } as Config
            });

            expect(res).toStrictEqual({ should: true, reason: 'facebook' });
        });

        it('should return false if facebook and not instant refresh', async () => {
            const connection = getTestConnection();
            const res = await shouldRefreshCredentials({
                connection,
                credentials: { type: 'OAUTH2', access_token: '', raw: {}, expires_at: new Date(Date.now() + 10000) },
                instantRefresh: false,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'facebook' } as Config
            });

            expect(res).toStrictEqual({ should: false, reason: 'facebook' });
        });
    });

    describe('microsoft-teams', () => {
        it('should return true if the dev portal access token is expired', async () => {
            const connection = getTestConnection({
                connection_config: {
                    devPortalAccessToken: { access_token: 'dev-portal-token', expires_at: new Date(Date.now() - 10000).toISOString() }
                }
            });
            const res = await shouldRefreshCredentials({
                connection,
                credentials: { type: 'OAUTH2', access_token: '', refresh_token: 'hello', raw: {}, expires_at: new Date(Date.now() + 100000000) },
                instantRefresh: false,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'microsoft-teams' } as Config
            });

            expect(res).toStrictEqual({ should: true, reason: 'expired_dev_portal_access_token' });
        });

        it('should return false if the dev portal access token is fresh', async () => {
            const connection = getTestConnection({
                connection_config: {
                    devPortalAccessToken: {
                        access_token: 'dev-portal-token',
                        expires_at: new Date(Date.now() + REFRESH_MARGIN_MS + 100000).toISOString()
                    }
                }
            });
            const res = await shouldRefreshCredentials({
                connection,
                credentials: {
                    type: 'OAUTH2',
                    access_token: '',
                    refresh_token: 'hello',
                    raw: {},
                    expires_at: new Date(Date.now() + REFRESH_MARGIN_MS + 100000)
                },
                instantRefresh: false,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'microsoft-teams' } as Config
            });

            expect(res).toStrictEqual({ should: false, reason: 'fresh' });
        });

        it('should ignore connections without a dev portal access token', async () => {
            const connection = getTestConnection();
            const res = await shouldRefreshCredentials({
                connection,
                credentials: {
                    type: 'OAUTH2',
                    access_token: '',
                    refresh_token: 'hello',
                    raw: {},
                    expires_at: new Date(Date.now() + REFRESH_MARGIN_MS + 100000)
                },
                instantRefresh: false,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'microsoft-teams' } as Config
            });

            expect(res).toStrictEqual({ should: false, reason: 'fresh' });
        });
    });

    describe('refresh token', () => {
        it('should return false if instant refresh but no refresh token', async () => {
            const connection = getTestConnection();
            const res = await shouldRefreshCredentials({
                connection,
                credentials: { type: 'OAUTH2', access_token: '', raw: {} },
                instantRefresh: true,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'github' } as Config
            });

            expect(res).toStrictEqual({ should: false, reason: 'expired_oauth2_no_refresh_token' });
        });

        it('should return true if instant refresh and refresh token', async () => {
            const connection = getTestConnection();
            const res = await shouldRefreshCredentials({
                connection,
                credentials: { type: 'OAUTH2', access_token: '', refresh_token: 'hello', raw: {} },
                instantRefresh: true,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'github' } as Config
            });

            expect(res).toStrictEqual({ should: true, reason: 'expired_oauth2_with_refresh_token' });
        });

        it.each(['microsoft-admin', 'microsoft-admin-cert', 'shopline-oauth'])(
            'should return true for %s even without a refresh token since it re-authenticates instead of refreshing',
            async (provider) => {
                const connection = getTestConnection();
                const res = await shouldRefreshCredentials({
                    connection,
                    credentials: { type: 'OAUTH2', access_token: '', raw: {} },
                    instantRefresh: true,
                    provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                    providerConfig: { provider } as Config
                });

                expect(res).toStrictEqual({ should: true, reason: 'expired_oauth2_reauth_no_refresh_token' });
            }
        );
    });

    describe('expires_at', () => {
        it('should return true if instant refresh even if not expired', async () => {
            const connection = getTestConnection();
            const res = await shouldRefreshCredentials({
                connection,
                credentials: { type: 'OAUTH2_CC', client_id: '', client_secret: '', token: '', expires_at: new Date(Date.now() + 10000), raw: {} },
                instantRefresh: true,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'brightcrowd' } as Config
            });

            expect(res).toStrictEqual({ should: true, reason: 'instant_refresh' });
        });

        it('should return true if expired', async () => {
            const connection = getTestConnection();
            const res = await shouldRefreshCredentials({
                connection,
                credentials: { type: 'OAUTH2_CC', client_id: '', client_secret: '', token: '', expires_at: new Date(Date.now() - 10000), raw: {} },
                instantRefresh: false,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'brightcrowd' } as Config
            });

            expect(res).toStrictEqual({ should: true, reason: 'expired' });
        });

        it('should return false if not expired', async () => {
            const connection = getTestConnection();
            const res = await shouldRefreshCredentials({
                connection,
                credentials: {
                    type: 'OAUTH2_CC',
                    client_id: '',
                    client_secret: '',
                    token: '',
                    expires_at: new Date(Date.now() + REFRESH_MARGIN_MS * 2),
                    raw: {}
                },
                instantRefresh: false,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'brightcrowd' } as Config
            });

            expect(res).toStrictEqual({ should: false, reason: 'fresh' });
        });

        it('should return false if no credentials.expires_at', async () => {
            const connection = getTestConnection();
            const res = await shouldRefreshCredentials({
                connection,
                credentials: { type: 'OAUTH2', access_token: '', refresh_token: 'token', raw: {} },
                instantRefresh: false,
                provider: { auth_mode: 'OAUTH2' } as ProviderOAuth2,
                providerConfig: { provider: 'brightcrowd' } as Config
            });

            expect(res).toStrictEqual({ should: false, reason: 'no_expires_at' });
        });
    });
});
