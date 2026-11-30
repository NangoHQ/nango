import { createHash, createHmac, createSign, randomUUID, X509Certificate } from 'crypto';

import braintree from 'braintree';
import qs from 'qs';

import { getProvider } from '@nangohq/providers';
import { axiosInstance, getLogger, stringifyError } from '@nangohq/utils';

import { signJWT } from '../auth/jwt.js';
import { assertSafeOAuthUrl, getOAuthAxiosRequestConfig } from '../services/proxy/outbound-policy.js';
import { assertOAuthUrlAllowed, makeOAuthUrl } from '../utils/connectionConfigValidation.js';
import { NangoError } from '../utils/error.js';
import { formatPem, getGlobalOAuthCallbackUrl, isTokenExpired, parseTokenExpirationDate } from '../utils/utils.js';

import type { Config as ProviderConfig } from '../models/index.js';
import type {
    AuthorizationTokenResponse,
    ConnectionConfig,
    DBConnectionDecrypted,
    OAuth2Credentials,
    ProviderOAuth2,
    RefreshTokenResponse
} from '@nangohq/types';

const stripeAppExpiresIn = 3600;
const corosExpiresIn = 2592000;
const workdayOauthExpiresIn = 3600;
const bullhornExpiresInMinutes = 10080;
const bullhornLoginUrl = 'https://rest-west.bullhornstaffing.com/rest-services/login';
const jobberExpiresIn = 3600;
const instagramExpiresIn = 3600;
const instagramLongLivedTokenUrl = 'https://graph.instagram.com/access_token';
const threadsExpiresIn = 3600;
const threadsLongLivedTokenUrl = 'https://graph.threads.net/access_token';

const logger = getLogger('Provider.Client');

const axios = {
    post: (url: string, data?: unknown, config?: Parameters<typeof axiosInstance.post>[2]) =>
        axiosInstance.post(url, data, { ...config, ...getOAuthAxiosRequestConfig() }),
    get: (url: string, config?: Parameters<typeof axiosInstance.get>[1]) => axiosInstance.get(url, { ...config, ...getOAuthAxiosRequestConfig() })
};

class ProviderClient {
    public shouldUseProviderClient(provider: string): boolean {
        switch (provider) {
            case 'agiloft':
            case 'braintree':
            case 'braintree-sandbox':
            case 'bullhorn':
            case 'coros':
            case 'coros-sandbox':
            case 'figma':
            case 'figjam':
            case 'facebook':
            case 'facebook-login-for-business':
            case 'instagram-login-for-business':
            case 'meta-mcp':
            case 'followupboss':
            case 'instagram':
            case 'jobber':
            case 'linear-mcp':
            case 'sentry-mcp':
            case 'microsoft-admin':
            case 'microsoft-admin-cert':
            case 'microsoft-teams':
            case 'microsoft-teams-bot':
            case 'one-drive':
            case 'sharepoint-online':
            case 'tiktok-ads':
            case 'tiktok-accounts':
            case 'tiktok-personal':
            case 'sentry-oauth':
            case 'stripe-app':
            case 'stripe-app-sandbox':
            case 'workday-oauth':
            case 'fanvue':
            case 'heygen':
            case 'mercury':
            case 'clover':
            case 'absorb-lms':
            case 'posthog-oauth':
            case 'walmart':
            case 'slack':
            case 'slack-mcp':
            case 'attio-mcp':
            case 'revolut-business':
            case 'scrollstash-mcp':
            case 'shopline-oauth':
            case 'threads':
            case 'deputy':
                return true;
            default:
                return false;
        }
    }

    public shouldIntrospectToken(provider: string): boolean {
        switch (provider) {
            case 'salesforce':
            case 'salesforce-cc':
            case 'salesforce-sandbox':
            case 'salesforce-experience-cloud':
            case 'salesforce-jwt':
                return true;
            default:
                return false;
        }
    }

    public async getToken(
        config: ProviderConfig,
        provider: ProviderOAuth2,
        tokenUrl: string,
        code: string,
        callBackUrl: string,
        codeVerifier: string,
        connectionConfig?: Record<string, string>,
        state?: string
    ): Promise<object> {
        try {
            await assertSafeOAuthUrl(tokenUrl);
        } catch (err) {
            throw new NangoError('request_token_external_error', { message: err instanceof Error ? err.message : 'Outbound URL blocked by policy' });
        }
        switch (config.provider) {
            case 'attio-mcp':
                return this.createAttioMcpToken(tokenUrl, code, config.oauth_client_id, callBackUrl, codeVerifier);
            case 'scrollstash-mcp':
                return this.createScrollstashMcpToken(tokenUrl, code, config.oauth_client_id, callBackUrl, codeVerifier);
            case 'agiloft':
                return this.createAgiloftToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'braintree':
            case 'braintree-sandbox':
                return this.createBraintreeToken(code, config.oauth_client_id, config.oauth_client_secret);
            case 'bullhorn':
                return this.createBullhornSession(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'coros':
            case 'coros-sandbox':
                return this.createCorosToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'figma':
            case 'figjam':
                return this.createFigmaToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'followupboss':
                return this.createFollowupbossToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl, state);
            case 'jobber':
                return this.createJobberToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret);
            case 'linear-mcp':
                return this.createLinearMcpToken(tokenUrl, code, config.oauth_client_id, callBackUrl, codeVerifier);
            case 'sentry-mcp':
                return this.createSentryMcpToken(tokenUrl, code, config.oauth_client_id, callBackUrl, codeVerifier);
            case 'facebook':
            case 'facebook-login-for-business':
            case 'instagram-login-for-business':
            case 'meta-mcp':
                return this.createFacebookToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl, codeVerifier);
            case 'instagram':
                return this.createInstagramToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'threads':
                return this.createThreadsToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'tiktok-ads':
                return this.createTiktokAdsToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret);
            case 'one-drive':
            case 'sharepoint-online':
                return this.createSharepointToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'microsoft-teams':
                return this.createMicrosoftTeamsToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'microsoft-teams-bot':
                return this.createMicrosoftTeamsBotToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'microsoft-admin':
                return this.createMicrosoftAdminToken(tokenUrl, config.oauth_client_id, { client_secret: config.oauth_client_secret }, config.oauth_scopes);
            case 'microsoft-admin-cert':
                return this.createMicrosoftAdminToken(
                    tokenUrl,
                    config.oauth_client_id,
                    this.microsoftCertificateAuth(tokenUrl, config.oauth_client_id, config.oauth_client_secret, config.custom?.['certificate']),
                    config.oauth_scopes
                );
            case 'sentry-oauth':
                return this.createSentryOauthToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret);
            case 'stripe-app':
            case 'stripe-app-sandbox':
                return this.createStripeAppToken(tokenUrl, code, config.oauth_client_secret, callBackUrl);
            case 'tiktok-accounts':
                return this.createTiktokAccountsToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'tiktok-personal':
                return this.createTiktokPersonalToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'workday-oauth':
                return this.createWorkdayOauthAccessToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl, codeVerifier);
            case 'fanvue':
                return this.createFanvueToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl, codeVerifier);
            case 'heygen':
                return this.createHeyGenToken(tokenUrl, code, config.oauth_client_id, callBackUrl, codeVerifier);
            case 'mercury':
                return this.createMercuryToken(tokenUrl, code, callBackUrl, codeVerifier);
            case 'clover':
                return this.createCloverToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret);
            case 'absorb-lms':
                return this.createAbsorbLmsToken(
                    tokenUrl,
                    code,
                    config.oauth_client_id,
                    config.oauth_client_secret,
                    callBackUrl,
                    connectionConfig?.['restApiKey'],
                    connectionConfig?.['apiVersion']
                );
            case 'posthog-oauth':
                return this.createPosthogOauthToken(tokenUrl, code, config.oauth_client_id, callBackUrl, codeVerifier);
            case 'walmart': {
                const sellerId = connectionConfig?.['sellerId'];
                if (!sellerId) throw new NangoError('missing_walmart_seller_id');
                return this.createWalmartToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl, sellerId);
            }
            case 'slack':
            case 'slack-mcp':
                return this.createSlackToken(
                    tokenUrl,
                    code,
                    config.oauth_client_id,
                    config.oauth_client_secret,
                    callBackUrl,
                    provider.alternate_access_token_response_path,
                    provider.disable_pkce ? undefined : codeVerifier
                );
            case 'revolut-business':
                return this.createRevolutToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret, callBackUrl);
            case 'shopline-oauth':
                return this.createShoplineToken(tokenUrl, code, config.oauth_client_id, config.oauth_client_secret);
            case 'deputy':
                return this.deputyTokenRequest(tokenUrl, {
                    ...(provider.token_params as Record<string, string>),
                    client_id: config.oauth_client_id,
                    client_secret: config.oauth_client_secret,
                    redirect_uri: callBackUrl,
                    code
                });
            default:
                throw new NangoError('unknown_provider_client');
        }
    }

    public async refreshToken(
        provider: ProviderOAuth2,
        config: ProviderConfig,
        connection: DBConnectionDecrypted,
        callbackUrl?: string | null
    ): Promise<object> {
        if (connection.credentials.type !== 'OAUTH2') {
            throw new NangoError('wrong_credentials_type');
        }

        const credentials = connection.credentials;
        const urlOptions = { integration: config, connectionId: connection.connection_id };
        const interpolatedTokenUrl = makeOAuthUrl(provider.token_url as string, connection.connection_config, urlOptions);
        const interpolatedRefreshUrl = provider.refresh_url ? makeOAuthUrl(provider.refresh_url, connection.connection_config, urlOptions) : null;
        assertOAuthUrlAllowed(provider, config, interpolatedTokenUrl, { connectionId: connection.connection_id });
        if (interpolatedRefreshUrl) {
            assertOAuthUrlAllowed(provider, config, interpolatedRefreshUrl, { connectionId: connection.connection_id });
        }

        try {
            await assertSafeOAuthUrl(interpolatedTokenUrl.href);
            if (interpolatedRefreshUrl) {
                await assertSafeOAuthUrl(interpolatedRefreshUrl.href);
            }
        } catch (err) {
            throw new NangoError('refresh_token_external_error', { message: err instanceof Error ? err.message : 'Outbound URL blocked by policy' });
        }

        if (
            config.provider !== 'facebook' &&
            config.provider !== 'meta-mcp' &&
            !credentials.refresh_token &&
            config.provider !== 'microsoft-admin' &&
            config.provider !== 'microsoft-admin-cert' &&
            config.provider !== 'instagram' &&
            config.provider !== 'shopline-oauth' &&
            config.provider !== 'threads'
        ) {
            throw new NangoError('missing_refresh_token');
        } else if (
            (config.provider === 'facebook' || config.provider === 'meta-mcp' || config.provider === 'instagram' || config.provider === 'threads') &&
            !credentials.access_token
        ) {
            throw new NangoError('missing_access_token');
        }

        switch (config.provider) {
            case 'agiloft':
                return this.refreshAgiloftToken(interpolatedTokenUrl.href, credentials.refresh_token!, config.oauth_client_secret);
            case 'bullhorn':
                return this.refreshBullhornSession(
                    provider.token_url as string,
                    credentials.refresh_token!,
                    config.oauth_client_id,
                    config.oauth_client_secret
                );
            case 'braintree':
            case 'braintree-sandbox':
                return this.refreshBraintreeToken(credentials.refresh_token!, config.oauth_client_id, config.oauth_client_secret);
            case 'coros':
            case 'coros-sandbox':
                return this.refreshCorosToken(
                    provider.refresh_url as string,
                    credentials.access_token,
                    credentials.refresh_token!,
                    config.oauth_client_id,
                    config.oauth_client_secret
                );
            case 'figma':
            case 'figjam':
                return this.refreshFigmaToken(provider.refresh_url as string, credentials.refresh_token!, config.oauth_client_id, config.oauth_client_secret);
            case 'followupboss':
                return this.refreshFollowupbossToken(interpolatedTokenUrl.href, credentials.refresh_token!, config.oauth_client_id, config.oauth_client_secret);
            case 'jobber':
                return this.refreshJobberToken(provider.token_url as string, credentials.refresh_token!, config.oauth_client_id, config.oauth_client_secret);
            case 'linear-mcp':
                return this.refreshLinearMcpToken(interpolatedTokenUrl.href, credentials.refresh_token!, config.oauth_client_id);
            case 'sentry-mcp':
                return this.refreshSentryMcpToken(interpolatedTokenUrl.href, credentials.refresh_token!, config.oauth_client_id);
            case 'facebook':
            case 'meta-mcp':
                return this.refreshFacebookToken(provider.token_url as string, credentials.access_token, config.oauth_client_id, config.oauth_client_secret);
            case 'instagram':
                return this.refreshInstagramToken(provider.refresh_url as string, credentials.access_token);
            case 'revolut-business':
                return this.refreshRevolutToken(
                    interpolatedRefreshUrl!.href,
                    credentials.refresh_token!,
                    config.oauth_client_id,
                    config.oauth_client_secret,
                    callbackUrl || getGlobalOAuthCallbackUrl()
                );
            case 'shopline-oauth':
                return this.refreshShoplineToken(interpolatedRefreshUrl!.href, config.oauth_client_id, config.oauth_client_secret);
            case 'threads':
                return this.refreshThreadsToken(provider.refresh_url as string, credentials.access_token);
            case 'one-drive':
            case 'sharepoint-online':
                return this.refreshSharepointToken(
                    provider.token_url as string,
                    credentials.refresh_token!,
                    config.oauth_client_id,
                    config.oauth_client_secret,
                    connection.connection_config
                );
            case 'microsoft-teams':
                return this.refreshMicrosoftTeamsToken(
                    interpolatedTokenUrl.href,
                    credentials.refresh_token!,
                    config.oauth_client_id,
                    config.oauth_client_secret,
                    connection.connection_config
                );
            case 'microsoft-teams-bot':
                return this.refreshMicrosoftTeamsBotToken(interpolatedTokenUrl.href, config.oauth_client_id, config.oauth_client_secret, connection);
            case 'microsoft-admin':
                return this.refreshMicrosoftAdminToken(
                    interpolatedTokenUrl.href,
                    config.oauth_client_id,
                    { client_secret: config.oauth_client_secret },
                    config.oauth_scopes
                );
            case 'microsoft-admin-cert':
                return this.refreshMicrosoftAdminToken(
                    interpolatedTokenUrl.href,
                    config.oauth_client_id,
                    this.microsoftCertificateAuth(
                        interpolatedTokenUrl.href,
                        config.oauth_client_id,
                        config.oauth_client_secret,
                        config.custom?.['certificate']
                    ),
                    config.oauth_scopes
                );
            case 'tiktok-accounts':
                return this.refreshTiktokAccountsToken(
                    provider.refresh_url as string,
                    credentials.refresh_token as string,
                    config.oauth_client_id,
                    config.oauth_client_secret
                );
            case 'tiktok-personal':
                return this.refreshTiktokPersonalToken(
                    provider.token_url as string,
                    credentials.refresh_token as string,
                    config.oauth_client_id,
                    config.oauth_client_secret
                );
            case 'sentry-oauth':
                return this.refreshSentryOauthToken(
                    interpolatedTokenUrl.href,
                    credentials.refresh_token as string,
                    config.oauth_client_id,
                    config.oauth_client_secret
                );
            case 'stripe-app':
            case 'stripe-app-sandbox':
                return this.refreshStripeAppToken(provider.token_url as string, credentials.refresh_token!, config.oauth_client_secret);
            case 'workday-oauth':
                return this.refreshWorkdayAccessToken(
                    interpolatedTokenUrl.href,
                    credentials.refresh_token!,
                    config.oauth_client_id,
                    config.oauth_client_secret,
                    connection.connection_config
                );
            case 'fanvue':
                return this.refreshFanvueToken(interpolatedTokenUrl.href, credentials.refresh_token!, config.oauth_client_id, config.oauth_client_secret);
            case 'mercury':
                return this.refreshMercuryToken(interpolatedTokenUrl.href, credentials.refresh_token!);
            case 'clover':
                return this.refreshCloverToken(interpolatedRefreshUrl!.href, credentials.refresh_token!, config.oauth_client_id);
            case 'heygen':
                return this.refreshHeyGenToken(provider.refresh_url as string, credentials.refresh_token!, config.oauth_client_id);
            case 'absorb-lms':
                return this.refreshAbsorbLmsToken(
                    interpolatedTokenUrl.href,
                    credentials.refresh_token!,
                    config.oauth_client_id,
                    config.oauth_client_secret,
                    connection.connection_config,
                    config.oauth_scopes ?? '',
                    connection.connection_config['apiVersion']
                );
            case 'posthog-oauth':
                return this.refreshPosthogOauthToken(interpolatedTokenUrl.href, credentials.refresh_token!, config.oauth_client_id);
            case 'walmart': {
                const sellerId = connection.connection_config['sellerId'];
                if (!sellerId) throw new NangoError('missing_walmart_seller_id');
                return this.refreshWalmartToken(
                    interpolatedTokenUrl.href,
                    credentials.refresh_token!,
                    config.oauth_client_id,
                    config.oauth_client_secret,
                    sellerId
                );
            }
            case 'slack':
            case 'slack-mcp':
                return this.refreshSlackToken(
                    interpolatedTokenUrl.href,
                    config.oauth_client_id,
                    config.oauth_client_secret,
                    connection,
                    provider.alternate_access_token_response_path
                );
            case 'attio-mcp':
                return this.refreshAttioMcpToken(interpolatedTokenUrl.href, credentials.refresh_token!, config.oauth_client_id);
            case 'scrollstash-mcp':
                return this.refreshScrollstashMcpToken(interpolatedTokenUrl.href, credentials.refresh_token!, config.oauth_client_id);
            case 'deputy':
                if (!interpolatedRefreshUrl) {
                    throw new NangoError('deputy_token_request_error', { message: 'Missing the Deputy install endpoint in the connection config' });
                }
                return this.deputyTokenRequest(interpolatedRefreshUrl.href, {
                    ...(provider.refresh_params as Record<string, string>),
                    client_id: config.oauth_client_id,
                    client_secret: config.oauth_client_secret,
                    redirect_uri: callbackUrl || getGlobalOAuthCallbackUrl(),
                    refresh_token: credentials.refresh_token!
                });
            default:
                throw new NangoError('unknown_provider_client');
        }
    }

    public async introspectedTokenExpired(config: ProviderConfig, connection: DBConnectionDecrypted): Promise<boolean> {
        const { credentials } = connection;

        if (credentials.type === 'OAUTH2' && (credentials.config_override?.client_id || credentials.config_override?.client_secret)) {
            config = {
                ...config,
                ...(credentials.config_override.client_id && { oauth_client_id: credentials.config_override.client_id }),
                ...(credentials.config_override.client_secret && { oauth_client_secret: credentials.config_override.client_secret })
            };
        }

        function resolveByType(): { accessToken: string; clientId: string; clientSecret: string } {
            switch (credentials.type) {
                case 'OAUTH2':
                    return { accessToken: credentials.access_token, clientId: config.oauth_client_id, clientSecret: config.oauth_client_secret };
                case 'TWO_STEP':
                    return { accessToken: credentials.token!, clientId: credentials['clientId'], clientSecret: credentials['clientSecret'] };
                case 'OAUTH2_CC':
                    return { accessToken: credentials.token, clientId: credentials.client_id, clientSecret: credentials.client_secret };
                default:
                    throw new NangoError('wrong_credentials_type');
            }
        }

        const connectionConfig = connection.connection_config as Record<string, string>;
        const { accessToken, clientId, clientSecret } = resolveByType();

        if (!accessToken) throw new NangoError('access_token_missing');
        if (!clientId || !clientSecret) throw new NangoError('client_credentials_missing');

        switch (config.provider) {
            case 'salesforce':
            case 'salesforce-cc':
            case 'salesforce-sandbox':
            case 'salesforce-experience-cloud':
            case 'salesforce-jwt':
                return this.introspectedSalesforceTokenExpired(config, connection, accessToken, clientId, clientSecret, connectionConfig);
            default:
                throw new NangoError('unknown_provider_client');
        }
    }

    private async createAgiloftToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        redirectUri: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const body = new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                client_id: clientId,
                redirect_uri: redirectUri
            });
            const response = await axios.post(tokenUrl, body.toString(), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                auth: { username: clientId, password: clientSecret }
            });
            if (response.status === 200 && response.data) {
                return { ...response.data };
            }
            throw new NangoError('agiloft_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('agiloft_token_request_error', stringifyError(err));
        }
    }

    private async refreshAgiloftToken(tokenUrl: string, refreshToken: string, clientSecret: string): Promise<RefreshTokenResponse> {
        try {
            const body = new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: refreshToken,
                md5_secret: clientSecret.substring(0, 20)
            });
            const response = await axios.post(tokenUrl, body.toString(), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });
            if (response.status === 200 && response.data) {
                return { ...response.data, refresh_token: refreshToken };
            }
            throw new NangoError('agiloft_refresh_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('agiloft_refresh_token_request_error', stringifyError(err));
        }
    }

    private base64url(input: Buffer | string): string {
        return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    private signRevolutClientAssertion(clientId: string, privateKeyPem: string, callBackUrl: string): string {
        const header = { alg: 'RS256', typ: 'JWT' };
        const payload = {
            iss: new URL(callBackUrl).host,
            sub: clientId,
            aud: 'https://revolut.com',
            exp: Math.floor(Date.now() / 1000) + 300
        };

        const signingInput = `${this.base64url(JSON.stringify(header))}.${this.base64url(JSON.stringify(payload))}`;
        const keyType = privateKeyPem.includes('RSA PRIVATE KEY') ? 'RSA PRIVATE KEY' : 'PRIVATE KEY';
        const signature = createSign('RSA-SHA256').update(signingInput).sign(formatPem(privateKeyPem, keyType), 'base64');

        return `${signingInput}.${this.base64url(Buffer.from(signature, 'base64'))}`;
    }

    private async createRevolutToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        privateKey: string,
        callBackUrl: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const clientAssertion = this.signRevolutClientAssertion(clientId, privateKey, callBackUrl);
            const body = qs.stringify({
                grant_type: 'authorization_code',
                code,
                client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
                client_assertion: clientAssertion
            });

            const response = await axios.post(tokenUrl, body, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            if (response.status === 200 && response.data?.access_token) {
                return {
                    access_token: response.data.access_token,
                    refresh_token: response.data.refresh_token,
                    expires_in: response.data.expires_in
                };
            }

            throw new NangoError('revolut_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('revolut_token_request_error', stringifyError(err));
        }
    }

    private async refreshRevolutToken(
        refreshUrl: string,
        refreshToken: string,
        clientId: string,
        privateKey: string,
        callBackUrl: string
    ): Promise<RefreshTokenResponse> {
        try {
            const clientAssertion = this.signRevolutClientAssertion(clientId, privateKey, callBackUrl);
            const body = qs.stringify({
                grant_type: 'refresh_token',
                refresh_token: refreshToken,
                client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
                client_assertion: clientAssertion
            });

            const response = await axios.post(refreshUrl, body, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            if (response.status === 200 && response.data?.access_token) {
                return {
                    access_token: response.data.access_token,
                    refresh_token: response.data.refresh_token ?? refreshToken,
                    expires_in: response.data.expires_in
                };
            }

            throw new NangoError('revolut_refresh_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('revolut_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createShoplineToken(tokenUrl: string, code: string, appKey: string, appSecret: string): Promise<AuthorizationTokenResponse> {
        try {
            const body = JSON.stringify({ code });
            const timestamp = Date.now().toString();
            const sign = createHmac('sha256', appSecret)
                .update(body + timestamp)
                .digest('hex');

            const response = await axios.post(tokenUrl, body, {
                headers: {
                    'Content-Type': 'application/json',
                    appkey: appKey,
                    timestamp,
                    sign
                }
            });

            if (response.status === 200 && response.data?.data?.accessToken) {
                const { accessToken, expireTime } = response.data.data;
                return {
                    access_token: accessToken,
                    expires_in: Math.floor((new Date(expireTime).getTime() - Date.now()) / 1000)
                };
            }

            throw new NangoError('shopline_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('shopline_token_request_error', stringifyError(err));
        }
    }

    private async refreshShoplineToken(refreshUrl: string, appKey: string, appSecret: string): Promise<RefreshTokenResponse> {
        try {
            const timestamp = Date.now().toString();
            const sign = createHmac('sha256', appSecret).update(timestamp).digest('hex');

            const response = await axios.post(refreshUrl, undefined, {
                headers: {
                    'Content-Type': 'application/json',
                    appkey: appKey,
                    timestamp,
                    sign
                }
            });

            if (response.status === 200 && response.data?.data?.accessToken) {
                const { accessToken, expireTime } = response.data.data;
                return {
                    access_token: accessToken,
                    expires_in: Math.floor((new Date(expireTime).getTime() - Date.now()) / 1000)
                };
            }

            throw new NangoError('shopline_refresh_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('shopline_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createFigmaToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        callBackUrl: string
    ): Promise<AuthorizationTokenResponse> {
        const params = new URLSearchParams();
        params.set('redirect_uri', callBackUrl);
        const body = {
            client_id: clientId,
            client_secret: clientSecret,
            code: code,
            grant_type: 'authorization_code'
        };
        const url = `${tokenUrl}?${params.toString()}`;
        const response = await axios.post(url, body);
        if (response.status === 200 && response.data !== null) {
            return {
                access_token: response.data['access_token'],
                refresh_token: response.data['refresh_token'],
                expires_in: response.data['expires_in']
            };
        }
        throw new NangoError('figma_token_request_error');
    }

    private async createFacebookToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        callBackUrl: string,
        codeVerifier: string
    ): Promise<AuthorizationTokenResponse> {
        const params = new URLSearchParams();
        params.set('redirect_uri', callBackUrl);
        const body = {
            client_id: clientId,
            client_secret: clientSecret,
            code: code,
            redirect_uri: callBackUrl,
            code_verifier: codeVerifier
        };
        const url = `${tokenUrl}?${params.toString()}`;
        const response = await axios.post(url, body);
        if (response.status === 200 && response.data !== null) {
            return {
                access_token: response.data['access_token'],
                expires_in: response.data['expires_in']
            };
        }
        throw new NangoError('facebook_token_request_error');
    }

    private async createTiktokAdsToken(tokenUrl: string, code: string, clientId: string, clientSecret: string): Promise<object> {
        try {
            const body = {
                secret: clientSecret,
                app_id: clientId,
                auth_code: code
            };

            const response = await axios.post(tokenUrl, body);

            if (response.status === 200 && response.data !== null) {
                return {
                    access_token: response.data.data['access_token'],
                    advertiser_ids: response.data.data['advertiser_ids'],
                    scope: response.data.data['scope'],
                    request_id: response.data['request_id']
                };
            }
            throw new NangoError('tiktok_token_request_error');
        } catch (err: any) {
            throw new NangoError('tiktok_token_request_error', err.message);
        }
    }

    private async createFollowupbossToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        redirectUri: string,
        state?: string
    ): Promise<object> {
        const body: Record<string, string> = {
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri
        };
        if (state) {
            body['state'] = state;
        }
        const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        try {
            const response = await axios.post(tokenUrl, qs.stringify(body), {
                headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }
            });
            if (response.status === 200 && response.data) {
                return response.data;
            }
            throw new NangoError('followupboss_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('followupboss_token_request_error', stringifyError(err));
        }
    }

    private async refreshFollowupbossToken(tokenUrl: string, refreshToken: string, clientId: string, clientSecret: string): Promise<RefreshTokenResponse> {
        const body = { grant_type: 'refresh_token', refresh_token: refreshToken };
        const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        try {
            const response = await axios.post(tokenUrl, qs.stringify(body), {
                headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }
            });
            if (response.status === 200 && response.data) {
                return response.data;
            }
            throw new NangoError('followupboss_refresh_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('followupboss_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createSentryOauthToken(tokenUrl: string, code: string, client_id: string, client_secret: string): Promise<object> {
        try {
            const body = {
                client_id,
                client_secret,
                grant_type: 'authorization_code',
                code
            };

            const response = await axios.post(tokenUrl, body);

            if (response.status === 201 && response.data) {
                const { token, refreshToken, expiresAt, ...rest } = response.data;

                return {
                    ...rest,
                    expires_at: expiresAt,
                    access_token: token,
                    refresh_token: refreshToken
                };
            }

            throw new NangoError('sentry_oauth_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('sentry_oauth_token_request_error', stringifyError(err));
        }
    }

    private async createBullhornSession(tokenUrl: string, code: string, client_id: string, client_secret: string, redirect_uri: string): Promise<object> {
        const tokenParams = {
            client_id,
            client_secret,
            grant_type: 'authorization_code',
            code,
            redirect_uri
        };

        try {
            const response = await axios.post(tokenUrl, null, { params: tokenParams });
            if (response.status === 200 && response.data?.access_token && response.data?.refresh_token) {
                const { access_token, refresh_token } = response.data;

                const sessionParams = {
                    version: '*',
                    access_token,
                    ttl: bullhornExpiresInMinutes
                };

                const sessionResponse = await axios.post(bullhornLoginUrl, null, { params: sessionParams });

                if (sessionResponse.status !== 200 || !sessionResponse.data?.restUrl || !sessionResponse.data?.BhRestToken) {
                    throw new NangoError('bullhorn_session_creation_failed', { cause: sessionResponse.data });
                }

                const { restUrl, BhRestToken } = sessionResponse.data;

                return {
                    restUrl,
                    expires_in: bullhornExpiresInMinutes * 60,
                    access_token: BhRestToken,
                    refresh_token
                };
            }

            throw new NangoError('bullhorn_session_request_error', { cause: response.data });
        } catch (err: any) {
            throw new NangoError('bullhorn_session_request_error', { cause: stringifyError(err) });
        }
    }

    private async refreshBullhornSession(tokenUrl: string, refresh_token: string, client_id: string, client_secret: string): Promise<object> {
        try {
            const tokenParams = {
                client_id,
                client_secret,
                grant_type: 'refresh_token',
                refresh_token
            };

            const response = await axios.post(tokenUrl, null, { params: tokenParams });

            if (response.status === 200 && response.data?.access_token && response.data?.refresh_token) {
                const { access_token, refresh_token } = response.data;

                const sessionParams = {
                    version: '*',
                    access_token,
                    ttl: bullhornExpiresInMinutes
                };

                const sessionResponse = await axios.post(bullhornLoginUrl, null, { params: sessionParams });

                if (sessionResponse.status !== 200 || !sessionResponse.data?.restUrl || !sessionResponse.data?.BhRestToken) {
                    throw new NangoError('bullhorn_session_refresh_failed', { cause: sessionResponse.data });
                }

                const { BhRestToken, restUrl } = sessionResponse.data;

                return {
                    restUrl,
                    expires_in: bullhornExpiresInMinutes * 60,
                    access_token: BhRestToken,
                    refresh_token
                };
            }

            throw new NangoError('bullhorn_session_refresh_error', { cause: response.data });
        } catch (err: any) {
            throw new NangoError('bullhorn_session_refresh_error', { cause: stringifyError(err) });
        }
    }

    private async createJobberToken(tokenUrl: string, code: string, client_id: string, client_secret: string): Promise<object> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };
            const body = {
                client_id,
                client_secret,
                grant_type: 'authorization_code',
                code
            };

            const response = await axios.post(tokenUrl, body, { headers: headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data,
                    expires_in: jobberExpiresIn
                };
            }

            throw new NangoError('jobber_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('jobber_token_request_error', stringifyError(err));
        }
    }

    private async refreshJobberToken(refreshTokenUrl: string, refresh_token: string, client_id: string, client_secret: string): Promise<object> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const body = {
                client_id,
                client_secret,
                grant_type: 'refresh_token',
                refresh_token
            };

            const response = await axios.post(refreshTokenUrl, body, { headers: headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data,
                    expires_in: jobberExpiresIn
                };
            }

            throw new NangoError('jobber_refresh_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('jobber_refresh_token_request_error', stringifyError(err));
        }
    }

    private async refreshSentryOauthToken(refreshTokenUrl: string, refresh_token: string, client_id: string, client_secret: string): Promise<object> {
        try {
            const body = {
                client_id,
                client_secret,
                grant_type: 'refresh_token',
                refresh_token
            };

            const response = await axios.post(refreshTokenUrl, body);

            if (response.status === 201 && response.data) {
                const { token, refreshToken, expiresAt, ...rest } = response.data;

                return {
                    ...rest,
                    expires_at: expiresAt,
                    access_token: token,
                    refresh_token: refreshToken
                };
            }

            throw new NangoError('sentry_oauth_refresh_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('sentry_oauth_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createStripeAppToken(tokenUrl: string, code: string, clientSecret: string, callback: string): Promise<object> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded',
                Authorization: 'Basic ' + Buffer.from(clientSecret + ':').toString('base64')
            };
            const body = {
                grant_type: 'authorization_code',
                code: code,
                redirect_uri: callback
            };

            const response = await axios.post(tokenUrl, body, { headers: headers });
            if (response.status === 200 && response.data) {
                return {
                    access_token: response.data['access_token'],
                    livemode: response.data['livemode'],
                    refresh_token: response.data['refresh_token'],
                    scope: response.data['scope'],
                    stripe_publishable_key: response.data['stripe_publishable_key'],
                    stripe_user_id: response.data['stripe_user_id'],
                    token_type: response.data['token_type'],
                    expires_in: stripeAppExpiresIn
                };
            }

            throw new NangoError('stripe_app_token_request_error');
        } catch (err: any) {
            throw new NangoError('stripe_app_token_request_error', stringifyError(err));
        }
    }

    private async refreshStripeAppToken(refreshTokenUrl: string, refreshToken: string, clientSecret: string): Promise<object> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded',
                Authorization: 'Basic ' + Buffer.from(clientSecret + ':').toString('base64')
            };

            const body = {
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            };

            const response = await axios.post(refreshTokenUrl, body, { headers: headers });

            if (response.status === 200 && response.data) {
                return {
                    access_token: response.data['access_token'],
                    livemode: response.data['livemode'],
                    refresh_token: response.data['refresh_token'],
                    scope: response.data['scope'],
                    stripe_publishable_key: response.data['stripe_publishable_key'],
                    stripe_user_id: response.data['stripe_user_id'],
                    token_type: response.data['token_type'],
                    expires_in: stripeAppExpiresIn
                };
            }
            throw new NangoError('stripe_app_token_refresh_request_error');
        } catch (err: any) {
            throw new NangoError('stripe_app_token_refresh_request_error', stringifyError(err));
        }
    }

    private async createTiktokAccountsToken(tokenUrl: string, code: string, client_id: string, client_secret: string, redirect_uri: string): Promise<object> {
        try {
            const body = {
                client_id,
                client_secret,
                grant_type: 'authorization_code',
                auth_code: code,
                redirect_uri
            };

            const response = await axios.post(tokenUrl, body);

            if (response.status === 200 && response.data && response.data.data) {
                return {
                    access_token: response.data.data['access_token'],
                    token_type: response.data.data['token_type'],
                    scope: response.data.data['scope'],
                    expires_in: response.data.data['expires_in'],
                    refresh_token: response.data.data['refresh_token'],
                    refresh_token_expires_in: response.data.data['refresh_token_expires_in'],
                    open_id: response.data.data['open_id'],
                    request_id: response.data['request_id']
                };
            }

            throw new NangoError('tiktok_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('tiktok_token_request_error', err.message);
        }
    }

    private async refreshTiktokAccountsToken(refreshTokenUrl: string, refreshToken: string, clientId: string, clientSecret: string): Promise<object> {
        try {
            const body = {
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            };

            const response = await axios.post(refreshTokenUrl, body);

            if (response.status === 200 && response.data && response.data.data) {
                return {
                    access_token: response.data.data['access_token'],
                    token_type: response.data.data['token_type'],
                    scope: response.data.data['scope'],
                    expires_in: response.data.data['expires_in'],
                    refresh_token: response.data.data['refresh_token'],
                    refresh_token_expires_in: response.data.data['refresh_token_expires_in'],
                    open_id: response.data.data['open_id'],
                    request_id: response.data['request_id']
                };
            }
            throw new NangoError('tiktok_token_refresh_request_error');
        } catch (err: any) {
            throw new NangoError('tiktok_token_refresh_request_error', err.message);
        }
    }

    private async createTiktokPersonalToken(tokenUrl: string, code: string, clientKey: string, clientSecret: string, redirectUri: string): Promise<object> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const body = {
                client_key: clientKey,
                client_secret: clientSecret,
                code,
                grant_type: 'authorization_code',
                redirect_uri: redirectUri
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('tiktok_personal_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('tiktok_personal_token_request_error', err.message);
        }
    }

    private async refreshTiktokPersonalToken(tokenUrl: string, refreshToken: string, clientKey: string, clientSecret: string): Promise<object> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const body = {
                client_key: clientKey,
                client_secret: clientSecret,
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('tiktok_personal_refresh_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('tiktok_personal_refresh_token_request_error', err.message);
        }
    }

    private async refreshFigmaToken(refreshTokenUrl: string, refreshToken: string, clientId: string, clientSecret: string): Promise<RefreshTokenResponse> {
        const body = {
            client_id: clientId,
            client_secret: clientSecret,
            refresh_token: refreshToken
        };
        const response = await axios.post(refreshTokenUrl, body);
        if (response.status === 200 && response.data !== null) {
            return {
                refresh_token: refreshToken,
                access_token: response.data['access_token'],
                expires_in: response.data['expires_in']
            };
        }
        throw new NangoError('figma_refresh_token_request_error');
    }

    private async refreshFacebookToken(refreshTokenUrl: string, accessToken: string, clientId: string, clientSecret: string): Promise<RefreshTokenResponse> {
        const queryParams = {
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'fb_exchange_token',
            fb_exchange_token: accessToken
        };
        const urlWithParams = `${refreshTokenUrl}?${qs.stringify(queryParams)}`;
        const response = await axios.post(urlWithParams);
        if (response.status === 200 && response.data !== null) {
            return {
                access_token: response.data['access_token'],
                expires_in: response.data['expires_in']
            };
        }
        throw new NangoError('facebook_refresh_token_request_error');
    }

    private async createInstagramToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        redirectUri: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const body = {
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: 'authorization_code',
                redirect_uri: redirectUri,
                code
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                // Exchange short-lived (24hr) token for long-lived (60 days) token
                const exchangeQueryParams = {
                    grant_type: 'ig_exchange_token',
                    access_token: response.data['access_token'],
                    client_secret: clientSecret
                };
                const exchangeUrl = `${instagramLongLivedTokenUrl}?${qs.stringify(exchangeQueryParams)}`;

                const exchangeResponse = await axios.get(exchangeUrl);

                if (exchangeResponse.status === 200 && exchangeResponse.data) {
                    return {
                        ...exchangeResponse.data
                    };
                }

                return {
                    ...response.data,
                    expires_in: instagramExpiresIn
                };
            }

            throw new NangoError('instagram_token_request_error');
        } catch (err: any) {
            throw new NangoError('instagram_token_request_error', stringifyError(err));
        }
    }

    private async refreshInstagramToken(refreshTokenUrl: string, accessToken: string): Promise<RefreshTokenResponse> {
        try {
            const queryParams = {
                grant_type: 'ig_refresh_token',
                access_token: accessToken
            };

            const urlWithParams = `${refreshTokenUrl}?${qs.stringify(queryParams)}`;
            const response = await axios.get(urlWithParams);

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('instagram_refresh_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('instagram_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createThreadsToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        redirectUri: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const body = {
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: 'authorization_code',
                redirect_uri: redirectUri,
                code
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                // Exchange short-lived (1hr) token for long-lived (60 days) token
                const exchangeQueryParams = {
                    grant_type: 'th_exchange_token',
                    access_token: response.data['access_token'],
                    client_secret: clientSecret
                };
                const exchangeUrl = `${threadsLongLivedTokenUrl}?${qs.stringify(exchangeQueryParams)}`;

                const exchangeResponse = await axios.get(exchangeUrl);

                if (exchangeResponse.status === 200 && exchangeResponse.data) {
                    return {
                        ...exchangeResponse.data
                    };
                }

                return {
                    ...response.data,
                    expires_in: threadsExpiresIn
                };
            }

            throw new NangoError('threads_token_request_error');
        } catch (err: any) {
            throw new NangoError('threads_token_request_error', stringifyError(err));
        }
    }

    private async refreshThreadsToken(refreshTokenUrl: string, accessToken: string): Promise<RefreshTokenResponse> {
        try {
            const queryParams = {
                grant_type: 'th_refresh_token',
                access_token: accessToken
            };

            const urlWithParams = `${refreshTokenUrl}?${qs.stringify(queryParams)}`;
            const response = await axios.get(urlWithParams);

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('threads_refresh_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('threads_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createBraintreeToken(code: string, clientId: string, clientSecret: string): Promise<object> {
        const gateway = new braintree.BraintreeGateway({ clientId: clientId, clientSecret: clientSecret });
        const res = await gateway.oauth.createTokenFromCode({ code: code });

        if (!('credentials' in res && 'accessToken' in res.credentials && 'refreshToken' in res.credentials && 'expiresAt' in res.credentials)) {
            throw new NangoError('braintree_token_request_error');
        }

        const creds = res['credentials'];

        return {
            access_token: creds['accessToken'],
            refresh_token: creds['refreshToken'],
            expires_at: creds['expiresAt']
        };
    }

    private async createCorosToken(tokenUrl: string, code: string, clientId: string, clientSecret: string, callback: string): Promise<object> {
        const headers = {
            'Content-Type': 'application/x-www-form-urlencoded'
        };
        const body = {
            client_id: clientId,
            redirect_uri: callback,
            code: code,
            client_secret: clientSecret,
            grant_type: 'authorization_code'
        };
        try {
            const response = await axios.post(tokenUrl, body, { headers: headers });
            if (response.status === 200 && response.data !== null && response.data['access_token']) {
                return {
                    access_token: response.data['access_token'],
                    refresh_token: response.data['refresh_token'],
                    expires_in: response.data['expires_in'],
                    openId: response.data['openId']
                };
            }
            const payload = {
                external_result: response.data.result,
                external_message: response.data.message
            };
            // Sample failure response: { "result": "5002", "message": "Unauthorized client ID" }
            throw new NangoError('request_token_external_error', payload);
        } catch (err: any) {
            throw new NangoError('request_token_external_error', err.message);
        }
    }

    private async refreshCorosToken(
        refreshTokenUrl: string,
        accessToken: string,
        refreshToken: string,
        clientId: string,
        clientSecret: string
    ): Promise<object> {
        const headers = {
            'Content-Type': 'application/x-www-form-urlencoded'
        };

        const body = {
            client_id: clientId,
            refresh_token: refreshToken,
            client_secret: clientSecret,
            grant_type: 'refresh_token'
        };
        try {
            const response = await axios.post(refreshTokenUrl, body, { headers: headers });
            if (response.status === 200 && response.data !== null && response.data.result === '0000') {
                // Sample success response: { "result": "0000", "message": "OK" }
                return {
                    access_token: accessToken,
                    refresh_token: refreshToken,
                    expires_in: corosExpiresIn
                };
            }
            const payload = {
                external_result: response.data.result,
                external_message: response.data.message
            };
            // Sample failure response: { "result": "1001", "message": "Service exceptions" }
            throw new NangoError('refresh_token_external_error', payload);
        } catch (err) {
            throw new NangoError('refresh_token_external_error', { message: err instanceof Error ? err.message : 'unknown error' });
        }
    }

    private async refreshBraintreeToken(refreshToken: string, clientId: string, clientSecret: string): Promise<object> {
        const gateway = new braintree.BraintreeGateway({ clientId: clientId, clientSecret: clientSecret });
        const res = await gateway.oauth.createTokenFromRefreshToken({ refreshToken: refreshToken });

        if (!('credentials' in res && 'accessToken' in res.credentials && 'refreshToken' in res.credentials && 'expiresAt' in res.credentials)) {
            throw new NangoError('braintree_token_refresh_error');
        }

        const creds = res['credentials'];

        return {
            access_token: creds['accessToken'],
            refresh_token: creds['refreshToken'],
            expires_at: creds['expiresAt']
        };
    }

    private async createWorkdayOauthAccessToken(
        tokenUrl: string,
        code: string,
        client_id: string,
        client_secret: string,
        redirect_uri: string,
        code_verifier: string
    ): Promise<object> {
        try {
            const body = {
                grant_type: 'authorization_code',
                code,
                redirect_uri,
                code_verifier
            };

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded',
                Authorization: 'Basic ' + Buffer.from(client_id + ':' + client_secret).toString('base64')
            };

            const response = await axios.post(tokenUrl, body, { headers: headers });

            if (response.status === 200 && response.data) {
                return {
                    access_token: response.data['access_token'],
                    refresh_token: response.data['refresh_token'],
                    expires_in: workdayOauthExpiresIn
                };
            }

            throw new NangoError('request_token_external_error', response.data);
        } catch (err: any) {
            throw new NangoError('request_token_external_error', err.message);
        }
    }

    private async refreshWorkdayAccessToken(
        refreshTokenUrl: string,
        refreshToken: string,
        client_id: string,
        client_secret: string,
        connectionConfig: ConnectionConfig
    ): Promise<RefreshTokenResponse> {
        try {
            const body = {
                refresh_token: refreshToken,
                grant_type: 'refresh_token'
            };
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded',
                Authorization: 'Basic ' + Buffer.from(client_id + ':' + client_secret).toString('base64')
            };

            const response = await axios.post(refreshTokenUrl, body, { headers: headers });
            if (response.status === 200 && response.data) {
                const refreshTokenToUse = connectionConfig['overrideTokenRefresh'] ? refreshToken : response.data['refresh_token'];
                return {
                    refresh_token: refreshTokenToUse,
                    access_token: response.data['access_token'],
                    expires_in: workdayOauthExpiresIn
                };
            }
            throw new NangoError('refresh_token_external_error', response.data);
        } catch (err: any) {
            throw new NangoError('refresh_token_external_error', err.message);
        }
    }

    private async createFanvueToken(
        tokenUrl: string,
        code: string,
        client_id: string,
        client_secret: string,
        redirect_uri: string,
        code_verifier: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const body = {
                grant_type: 'authorization_code',
                code,
                redirect_uri,
                code_verifier
            };

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded',
                Authorization: 'Basic ' + Buffer.from(client_id + ':' + client_secret).toString('base64')
            };

            const response = await axios.post(tokenUrl, body, { headers: headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('fanvue_token_request_error');
        } catch (err: any) {
            throw new NangoError('fanvue_token_request_error', stringifyError(err));
        }
    }

    private async refreshFanvueToken(refreshTokenUrl: string, refreshToken: string, client_id: string, client_secret: string): Promise<RefreshTokenResponse> {
        try {
            const body = {
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            };
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded',
                Authorization: 'Basic ' + Buffer.from(client_id + ':' + client_secret).toString('base64')
            };

            const response = await axios.post(refreshTokenUrl, body, { headers: headers });
            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }
            throw new NangoError('fanvue_refresh_token_request_error');
        } catch (err: any) {
            throw new NangoError('fanvue_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createMercuryToken(tokenUrl: string, code: string, redirect_uri: string, code_verifier: string): Promise<AuthorizationTokenResponse> {
        try {
            const body = new URLSearchParams({
                code,
                grant_type: 'authorization_code',
                redirect_uri,
                code_verifier
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('mercury_token_request_error');
        } catch (err: any) {
            throw new NangoError('mercury_token_request_error', stringifyError(err));
        }
    }

    private async refreshMercuryToken(tokenUrl: string, refreshToken: string): Promise<RefreshTokenResponse> {
        try {
            const body = new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }
            throw new NangoError('mercury_refresh_token_request_error');
        } catch (err: any) {
            throw new NangoError('mercury_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createCloverToken(tokenUrl: string, code: string, client_id: string, client_secret: string): Promise<AuthorizationTokenResponse> {
        try {
            const response = await axios.post(tokenUrl, { client_id, client_secret, code }, { headers: { 'Content-Type': 'application/json' } });

            if (response.status === 200 && response.data) {
                const { access_token_expiration, ...rest } = response.data;
                return {
                    ...rest,
                    expires_at: access_token_expiration
                };
            }

            throw new NangoError('clover_token_request_error');
        } catch (err: any) {
            throw new NangoError('clover_token_request_error', stringifyError(err));
        }
    }

    private async refreshCloverToken(refreshUrl: string, refresh_token: string, client_id: string): Promise<RefreshTokenResponse> {
        try {
            const response = await axios.post(refreshUrl, { client_id, refresh_token }, { headers: { 'Content-Type': 'application/json' } });

            if (response.status === 200 && response.data) {
                const { access_token_expiration, ...rest } = response.data;
                return {
                    ...rest,
                    expires_at: access_token_expiration
                };
            }

            throw new NangoError('clover_refresh_token_request_error');
        } catch (err: any) {
            throw new NangoError('clover_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createHeyGenToken(
        tokenUrl: string,
        code: string,
        client_id: string,
        redirect_uri: string,
        code_verifier: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const body = new URLSearchParams({
                code,
                client_id,
                grant_type: 'authorization_code',
                redirect_uri,
                code_verifier
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('heygen_token_request_error');
        } catch (err: any) {
            throw new NangoError('heygen_token_request_error', stringifyError(err));
        }
    }

    private async refreshHeyGenToken(refreshTokenUrl: string, refreshToken: string, client_id: string): Promise<RefreshTokenResponse> {
        try {
            const body = new URLSearchParams({
                client_id,
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(refreshTokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }
            throw new NangoError('heygen_refresh_token_request_error');
        } catch (err: any) {
            throw new NangoError('heygen_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createAbsorbLmsToken(
        tokenUrl: string,
        code: string,
        client_id: string,
        client_secret: string,
        redirect_uri: string,
        restApiKey: string | undefined,
        apiVersion: string | undefined
    ): Promise<AuthorizationTokenResponse> {
        if (!restApiKey) throw new NangoError('missing_connection_config', { config: 'restApiKey' });
        if (!apiVersion) throw new NangoError('missing_connection_config', { config: 'apiVersion' });
        try {
            const body = new URLSearchParams({
                grant_type: 'authorization_code',
                client_id,
                client_secret,
                code,
                redirect_uri,
                nonce: crypto.randomUUID()
            });
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded',
                'x-api-version': apiVersion,
                'x-api-key': restApiKey
            };
            const response = await axios.post(tokenUrl, body.toString(), { headers });
            if (response.status >= 200 && response.status < 300 && response.data) return { ...response.data };
            throw new NangoError('absorb_lms_token_request_error');
        } catch (err: any) {
            throw new NangoError('absorb_lms_token_request_error', stringifyError(err));
        }
    }

    private async refreshAbsorbLmsToken(
        tokenUrl: string,
        refreshToken: string,
        client_id: string,
        client_secret: string,
        connection_config: ConnectionConfig,
        scope: string,
        apiVersion: string | undefined
    ): Promise<RefreshTokenResponse> {
        const restApiKey = connection_config['restApiKey'];
        if (!restApiKey) throw new NangoError('missing_connection_config', { config: 'restApiKey' });
        if (!apiVersion) throw new NangoError('missing_connection_config', { config: 'apiVersion' });
        try {
            const body = new URLSearchParams({
                grant_type: 'refresh_token',
                client_id,
                client_secret,
                refresh_token: refreshToken,
                nonce: crypto.randomUUID(),
                scope
            });
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded',
                'x-api-version': apiVersion,
                'x-api-key': restApiKey
            };
            const response = await axios.post(tokenUrl, body.toString(), { headers });
            if (response.status >= 200 && response.status < 300 && response.data) return { ...response.data };
            throw new NangoError('absorb_lms_refresh_token_request_error');
        } catch (err: any) {
            throw new NangoError('absorb_lms_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createPosthogOauthToken(
        tokenUrl: string,
        code: string,
        client_id: string,
        redirect_uri: string,
        code_verifier: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const body = new URLSearchParams({
                code,
                client_id,
                grant_type: 'authorization_code',
                redirect_uri,
                code_verifier
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('posthog_oauth_token_request_error');
        } catch (err: any) {
            throw new NangoError('posthog_oauth_token_request_error', stringifyError(err));
        }
    }

    private async deputyTokenRequest(url: string, params: Record<string, string>): Promise<RefreshTokenResponse> {
        let response;
        try {
            response = await axios.post(url, new URLSearchParams(params).toString(), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });
        } catch (err: any) {
            throw new NangoError('deputy_token_request_error', stringifyError(err));
        }

        if (response.status !== 200 || !response.data?.access_token) {
            throw new NangoError('deputy_token_request_error', stringifyError({ message: 'No access token in the Deputy response', response }));
        }

        const { endpoint } = response.data;
        return {
            ...response.data,
            ...(typeof endpoint === 'string' ? { endpoint: endpoint.replace(/^https?:\/\//, '').replace(/\/+$/, '') } : {})
        };
    }

    private async refreshPosthogOauthToken(tokenUrl: string, refreshToken: string, client_id: string): Promise<RefreshTokenResponse> {
        try {
            const body = new URLSearchParams({
                client_id,
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }
            throw new NangoError('posthog_oauth_refresh_token_request_error');
        } catch (err: any) {
            throw new NangoError('posthog_oauth_refresh_token_request_error', stringifyError(err));
        }
    }

    private walmartHeaders(clientId: string, clientSecret: string, sellerId: string): Record<string, string> {
        return {
            Authorization: 'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded',
            'WM_SVC.name': 'Walmart Marketplace',
            'WM_QOS.CORRELATION_ID': randomUUID(),
            'WM_PARTNER.id': sellerId
        };
    }

    private async createWalmartToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        redirectUri: string,
        sellerId: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const body = new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                redirect_uri: redirectUri
            });

            const response = await axios.post(tokenUrl, body.toString(), { headers: this.walmartHeaders(clientId, clientSecret, sellerId) });

            if (response.status === 200 && response.data) {
                return response.data;
            }
            throw new NangoError('request_token_external_error', response.data);
        } catch (err: any) {
            throw new NangoError('request_token_external_error', stringifyError(err));
        }
    }

    private async refreshWalmartToken(
        tokenUrl: string,
        refreshToken: string,
        clientId: string,
        clientSecret: string,
        sellerId: string
    ): Promise<RefreshTokenResponse> {
        try {
            const body = new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            });

            const response = await axios.post(tokenUrl, body.toString(), { headers: this.walmartHeaders(clientId, clientSecret, sellerId) });

            if (response.status === 200 && response.data) {
                return { ...response.data, refresh_token: refreshToken };
            }
            throw new NangoError('refresh_token_external_error', response.data);
        } catch (err: any) {
            throw new NangoError('refresh_token_external_error', stringifyError(err));
        }
    }

    private async introspectedSalesforceTokenExpired(
        config: ProviderConfig,
        connection: DBConnectionDecrypted,
        accessToken: string,
        clientId: string,
        clientSecret: string,
        connectionConfig: Record<string, string>
    ): Promise<boolean> {
        if (!connectionConfig['instance_url']) {
            throw new NangoError('salesforce_instance_url_missing');
        }

        const url = `${connectionConfig['instance_url']}/services/oauth2/introspect`;

        // The client secret is sent here, and instance_url can be set on import or through connect session defaults.
        const provider = getProvider(config.provider);
        if (!provider) {
            throw new NangoError('unknown_provider_template');
        }
        assertOAuthUrlAllowed(provider, config, url, { connectionId: connection.connection_id });

        const headers = {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Accept-Encoding': 'application/json'
        };

        const body = {
            token: accessToken,
            client_id: clientId,
            client_secret: clientSecret,
            token_type_hint: 'access_token'
        };

        try {
            const res = await axios.post(url, body, { headers: headers });

            if (res.status != 200 || res.data == null || !res.data['active'] || res.data['exp'] == null) {
                return true;
            }

            const expireDate = parseTokenExpirationDate(res.data['exp']);

            return isTokenExpired(expireDate, 15 * 60);
        } catch (err) {
            logger.error('introspectSalesforce', stringifyError(err));
            // TODO add observability
            return true;
        }
    }

    private async createSharepointToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        redirectUri: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const body = {
                client_id: clientId,
                client_secret: clientSecret,
                code: code,
                redirect_uri: redirectUri,
                grant_type: 'authorization_code'
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('sharepoint_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('sharepoint_token_request_error', err.message);
        }
    }

    private async createMicrosoftTeamsToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        redirectUri: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const body = {
                client_id: clientId,
                client_secret: clientSecret,
                code: code,
                redirect_uri: redirectUri,
                grant_type: 'authorization_code'
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('microsoft_teams_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('microsoft_teams_token_request_error', stringifyError(err));
        }
    }

    private async createMicrosoftTeamsBotToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        redirectUri: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const body = {
                client_id: clientId,
                client_secret: clientSecret,
                code: code,
                redirect_uri: redirectUri,
                grant_type: 'authorization_code'
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('microsoft_teams_bot_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('microsoft_teams_bot_token_request_error', stringifyError(err));
        }
    }

    private async refreshSharepointToken(
        tokenUrl: string,
        refreshToken: string,
        clientId: string,
        clientSecret: string,
        connectionConfig: ConnectionConfig
    ): Promise<object> {
        try {
            let sharepointAccessToken: Record<string, string> | undefined = undefined;
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            if (connectionConfig['sharepointAccessToken'] && connectionConfig['sharepointAccessToken']['refresh_token']) {
                const tenantId = connectionConfig['tenantId'];
                if (!tenantId) {
                    throw new NangoError('sharepoint_tenant_id_missing');
                }

                const sharepointTokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;

                const sharepointBody = {
                    client_id: clientId,
                    client_secret: clientSecret,
                    refresh_token: connectionConfig['sharepointAccessToken']['refresh_token'],
                    grant_type: 'refresh_token',
                    scope: `https://${tenantId}.sharepoint.com/Sites.Read.All`
                };

                const sharepointResponse = await axios.post(sharepointTokenUrl, sharepointBody, { headers });

                if (sharepointResponse.status === 200 && sharepointResponse.data) {
                    const expires_at = Date.now() + sharepointResponse.data.expires_in * 1000;

                    sharepointAccessToken = {
                        ...sharepointResponse.data,
                        expires_at
                    };
                } else {
                    throw new NangoError('sharepoint_refresh_token_request_error', sharepointResponse.data);
                }
            }

            const body = {
                client_id: clientId,
                client_secret: clientSecret,
                refresh_token: refreshToken,
                grant_type: 'refresh_token'
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data,
                    sharepointAccessToken
                };
            }

            throw new NangoError('sharepoint_refresh_token_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('sharepoint_refresh_token_request_error', err.message);
        }
    }

    private async refreshMicrosoftTeamsToken(
        tokenUrl: string,
        refreshToken: string,
        clientId: string,
        clientSecret: string,
        connectionConfig: ConnectionConfig
    ): Promise<object> {
        try {
            let devPortalAccessToken: Record<string, string> | undefined = undefined;
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            if (connectionConfig['devPortalAccessToken'] && connectionConfig['devPortalAccessToken']['refresh_token']) {
                const tenantId = connectionConfig['tenantId'];
                if (!tenantId) {
                    throw new NangoError('microsoft_teams_tenant_id_missing');
                }

                const devPortalTokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;

                try {
                    await assertSafeOAuthUrl(devPortalTokenUrl);
                } catch (err) {
                    throw new NangoError('refresh_token_external_error', {
                        message: err instanceof Error ? err.message : 'Outbound URL blocked by policy'
                    });
                }

                const devPortalBody = {
                    client_id: clientId,
                    client_secret: clientSecret,
                    refresh_token: connectionConfig['devPortalAccessToken']['refresh_token'],
                    grant_type: 'refresh_token',
                    scope: 'https://dev.teams.microsoft.com/AppDefinitions.ReadWrite'
                };

                const devPortalResponse = await axios.post(devPortalTokenUrl, devPortalBody, { headers });

                if (devPortalResponse.status === 200 && devPortalResponse.data) {
                    const expires_at = Date.now() + devPortalResponse.data.expires_in * 1000;

                    devPortalAccessToken = {
                        ...devPortalResponse.data,
                        expires_at
                    };
                } else {
                    throw new NangoError('microsoft_teams_refresh_token_request_error', devPortalResponse.data);
                }
            }

            const body = {
                client_id: clientId,
                client_secret: clientSecret,
                refresh_token: refreshToken,
                grant_type: 'refresh_token'
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data,
                    devPortalAccessToken
                };
            }

            throw new NangoError('microsoft_teams_refresh_token_request_error', response.data);
        } catch (err: any) {
            // Preserve the provider error body when the failure is an axios error, matching what
            // `getFreshOAuth2Credentials` surfaces via `logCtx.http({ meta: { body } })` on the
            // standard OAuth refresh path. Falls back to `err.message` for non-axios failures.
            const providerBody = err?.response?.data;
            const providerStatus = err?.response?.status;
            if (providerBody !== undefined) {
                logger.warning(
                    `microsoft-teams refresh token request failed: status=${String(providerStatus)} body=${typeof providerBody === 'string' ? providerBody : JSON.stringify(providerBody)}`
                );
                throw new NangoError('microsoft_teams_refresh_token_request_error', {
                    status: providerStatus,
                    body: providerBody
                });
            }
            throw new NangoError('microsoft_teams_refresh_token_request_error', err.message);
        }
    }

    private pickMinExpiresIn(primary: Record<string, any>, secondary?: Record<string, any>): number | undefined {
        const primaryExpiresIn = Number(primary['expires_in']) || undefined;
        const secondaryExpiresIn = secondary ? Number(secondary['expires_in']) || undefined : undefined;
        return primaryExpiresIn !== undefined && secondaryExpiresIn !== undefined
            ? Math.min(primaryExpiresIn, secondaryExpiresIn)
            : (primaryExpiresIn ?? secondaryExpiresIn);
    }

    private async createSlackToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        clientSecret: string,
        redirectUri: string,
        alternateTokenPath?: string,
        codeVerifier?: string
    ): Promise<object> {
        try {
            const body = new URLSearchParams({
                client_id: clientId,
                client_secret: clientSecret,
                code,
                redirect_uri: redirectUri,
                grant_type: 'authorization_code',
                ...(codeVerifier && { code_verifier: codeVerifier })
            });
            const response = await axios.post(tokenUrl, body.toString(), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
            if (response.status === 200 && response.data) {
                const data = response.data as Record<string, any>;
                if (data['ok'] === false) {
                    throw new NangoError('slack_token_request_error', data['error'] ?? 'token_request_failed');
                }
                const secondary = alternateTokenPath ? (data[alternateTokenPath] as Record<string, any> | undefined) : undefined;
                const minExpiresIn = this.pickMinExpiresIn(data, secondary);
                return { ...data, ...(minExpiresIn !== undefined && { expires_in: minExpiresIn }) };
            }
            throw new NangoError('slack_token_request_error', response.data);
        } catch (err: any) {
            if (err instanceof NangoError) {
                throw err;
            }
            throw new NangoError('slack_token_request_error', err.message);
        }
    }

    private async refreshSlackToken(
        tokenUrl: string,
        clientId: string,
        clientSecret: string,
        connection: DBConnectionDecrypted,
        alternateTokenPath?: string
    ): Promise<object> {
        try {
            const credentials = connection.credentials as OAuth2Credentials;
            const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };

            const botBody = new URLSearchParams({
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: 'refresh_token',
                refresh_token: credentials.refresh_token!
            });
            const botResponse = await axios.post(tokenUrl, botBody.toString(), { headers });
            if (botResponse.status !== 200 || !botResponse.data) {
                throw new NangoError('slack_refresh_token_request_error', botResponse.data);
            }
            if (botResponse.data?.ok === false) {
                throw new NangoError('slack_refresh_token_request_error', botResponse.data?.error ?? 'token_refresh_failed');
            }

            const raw = credentials.raw as Record<string, any> | undefined;
            const userRefreshToken = alternateTokenPath ? (raw?.[alternateTokenPath]?.['refresh_token'] as string | undefined) : undefined;
            // Skip dual refresh when the user refresh token is absent or identical to the bot refresh token.
            // Identical means the connection is user-only (credentials.refresh_token was derived from
            // raw[alternateTokenPath]) — consuming the same refresh token twice would invalidate it.
            if (!userRefreshToken || userRefreshToken === credentials.refresh_token) {
                return botResponse.data;
            }

            const userBody = new URLSearchParams({
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: 'refresh_token',
                refresh_token: userRefreshToken
            });

            // User token refresh is non-fatal, if it fails, preserve existing user token data so
            // the next refresh cycle can retry rather than losing it entirely.
            const userResponse = await (async () => {
                try {
                    const res = await axios.post(tokenUrl, userBody.toString(), { headers });
                    // Slack returns 200 with ok: false on error
                    return res.data?.ok === false ? null : res;
                } catch {
                    return null;
                }
            })();

            if (!userResponse) {
                return {
                    ...botResponse.data,
                    ...(alternateTokenPath && raw?.[alternateTokenPath]?.['refresh_token'] && { [alternateTokenPath]: raw[alternateTokenPath] })
                };
            }

            const userTokenData = (alternateTokenPath ? (userResponse.data[alternateTokenPath] ?? userResponse.data) : userResponse.data) as Record<
                string,
                unknown
            >;
            const minExpiresIn = this.pickMinExpiresIn(botResponse.data, userTokenData as Record<string, any>);

            return {
                ...botResponse.data,
                ...(alternateTokenPath && { [alternateTokenPath]: userTokenData }),
                ...(minExpiresIn !== undefined && { expires_in: minExpiresIn })
            };
        } catch (err: any) {
            if (err instanceof NangoError) {
                throw err;
            }
            throw new NangoError('slack_refresh_token_request_error', err.message);
        }
    }

    private async refreshMicrosoftTeamsBotToken(tokenUrl: string, clientId: string, clientSecret: string, connection: DBConnectionDecrypted): Promise<object> {
        try {
            const credentials = connection.credentials as OAuth2Credentials;
            const connectionConfig = connection.connection_config;
            const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };

            const graphBody = {
                client_id: clientId,
                client_secret: clientSecret,
                refresh_token: credentials.refresh_token!,
                grant_type: 'refresh_token'
            };
            const graphResponse = await axios.post(tokenUrl, graphBody, { headers });
            if (graphResponse.status !== 200 || !graphResponse.data) {
                throw new NangoError('microsoft_teams_bot_refresh_token_request_error', graphResponse.data);
            }
            const graphToken = graphResponse.data as Record<string, unknown>;

            const botHostTenantId = connectionConfig['botHostTenantId'];
            if (!botHostTenantId) {
                return graphToken;
            }

            const botTokenUrl = `https://login.microsoftonline.com/${botHostTenantId}/oauth2/v2.0/token`;
            const botBody = new URLSearchParams({
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: 'client_credentials',
                scope: 'https://api.botframework.com/.default'
            });
            const botResponse = await axios.post(botTokenUrl, botBody.toString(), { headers });
            if (botResponse.status !== 200 || !botResponse.data?.access_token) {
                throw new NangoError('microsoft_teams_bot_bot_token_request_error', botResponse.data);
            }
            const expiresIn = Number(botResponse.data.expires_in) || 3600;
            const botFrameworkAccessToken = {
                access_token: botResponse.data.access_token,
                expires_in: botResponse.data.expires_in,
                expires_at: Date.now() + expiresIn * 1000
            };
            return {
                ...graphToken,
                botFrameworkAccessToken
            };
        } catch (err: any) {
            throw new NangoError('microsoft_teams_bot_refresh_token_request_error', stringifyError(err));
        }
    }

    // Microsoft certificate credentials: a JWT signed with the app's private key, naming the certificate by its SHA-256 thumbprint.
    // https://learn.microsoft.com/en-us/entra/identity-platform/certificate-credentials
    private microsoftCertificateAuth(tokenUrl: string, clientId: string, privateKeyPem: string, certificatePem: string | undefined): Record<string, string> {
        if (!privateKeyPem || !certificatePem) {
            throw new NangoError('microsoft_admin_token_request_error', 'The integration needs both the private key and the certificate');
        }
        const thumbprint = createHash('sha256')
            .update(new X509Certificate(formatPem(certificatePem, 'CERTIFICATE')).raw)
            .digest();
        const now = Math.floor(Date.now() / 1000);
        const keyType = privateKeyPem.includes('RSA PRIVATE KEY') ? 'RSA PRIVATE KEY' : 'PRIVATE KEY';
        const clientAssertion = signJWT({
            payload: { aud: tokenUrl, iss: clientId, sub: clientId, jti: randomUUID(), nbf: now, iat: now, exp: now + 300 },
            secretOrPrivateKey: formatPem(privateKeyPem, keyType),
            options: { algorithm: 'PS256', header: { alg: 'PS256', typ: 'JWT', 'x5t#S256': this.base64url(thumbprint) } }
        });

        return {
            client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
            client_assertion: clientAssertion
        };
    }

    private async createMicrosoftAdminToken(
        tokenUrl: string,
        clientId: string,
        clientAuth: Record<string, string>,
        oauthScopes?: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const scope = String(oauthScopes).split(',').join(' ').trim();

            const body = {
                client_id: clientId,
                ...clientAuth,
                grant_type: 'client_credentials',
                scope
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('microsoft_admin_token_request_error', stringifyError({ response }));
        } catch (err: any) {
            if (err instanceof NangoError) {
                throw err;
            }
            throw new NangoError('microsoft_admin_token_request_error', stringifyError(err));
        }
    }

    private async refreshMicrosoftAdminToken(
        tokenUrl: string,
        clientId: string,
        clientAuth: Record<string, string>,
        oauthScopes?: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const scope = String(oauthScopes).split(',').join(' ').trim();

            const body = {
                client_id: clientId,
                ...clientAuth,
                grant_type: 'client_credentials',
                scope
            };

            const response = await axios.post(tokenUrl, body, { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('microsoft_admin_token_refresh_request_error', response.data);
        } catch (err: any) {
            throw new NangoError('microsoft_admin_token_refresh_request_error', err.message);
        }
    }

    private async createAttioMcpToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        redirectUri: string,
        codeVerifier: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const body = new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                client_id: clientId,
                redirect_uri: redirectUri,
                code_verifier: codeVerifier
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('attio_mcp_token_request_error');
        } catch (err: any) {
            throw new NangoError('attio_mcp_token_request_error', stringifyError(err));
        }
    }

    private async refreshAttioMcpToken(tokenUrl: string, refreshToken: string, clientId: string): Promise<RefreshTokenResponse> {
        try {
            const body = new URLSearchParams({
                client_id: clientId,
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('attio_mcp_refresh_token_request_error');
        } catch (err: any) {
            throw new NangoError('attio_mcp_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createScrollstashMcpToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        redirectUri: string,
        codeVerifier: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const body = new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                client_id: clientId,
                redirect_uri: redirectUri,
                code_verifier: codeVerifier
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('scrollstash_mcp_token_request_error');
        } catch (err: any) {
            throw new NangoError('scrollstash_mcp_token_request_error', stringifyError(err));
        }
    }

    private async refreshScrollstashMcpToken(tokenUrl: string, refreshToken: string, clientId: string): Promise<RefreshTokenResponse> {
        try {
            const body = new URLSearchParams({
                client_id: clientId,
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('scrollstash_mcp_refresh_token_request_error');
        } catch (err: any) {
            throw new NangoError('scrollstash_mcp_refresh_token_request_error', stringifyError(err));
        }
    }

    // TODO: move to oauth.controller.ts for all MCP_OAUTH2 providers once confirmed none expect an empty client_secret in the body
    private async createLinearMcpToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        redirectUri: string,
        codeVerifier: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const body = new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                client_id: clientId,
                redirect_uri: redirectUri,
                code_verifier: codeVerifier
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('linear_mcp_token_request_error');
        } catch (err: any) {
            throw new NangoError('linear_mcp_token_request_error', stringifyError(err));
        }
    }

    private async refreshLinearMcpToken(tokenUrl: string, refreshToken: string, clientId: string): Promise<RefreshTokenResponse> {
        try {
            const body = new URLSearchParams({
                client_id: clientId,
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('linear_mcp_refresh_token_request_error');
        } catch (err: any) {
            throw new NangoError('linear_mcp_refresh_token_request_error', stringifyError(err));
        }
    }

    private async createSentryMcpToken(
        tokenUrl: string,
        code: string,
        clientId: string,
        redirectUri: string,
        codeVerifier: string
    ): Promise<AuthorizationTokenResponse> {
        try {
            const body = new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                client_id: clientId,
                redirect_uri: redirectUri,
                code_verifier: codeVerifier
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('sentry_mcp_token_request_error');
        } catch (err) {
            throw new NangoError('sentry_mcp_token_request_error', stringifyError(err));
        }
    }

    private async refreshSentryMcpToken(tokenUrl: string, refreshToken: string, clientId: string): Promise<RefreshTokenResponse> {
        try {
            const body = new URLSearchParams({
                client_id: clientId,
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            });

            const headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };

            const response = await axios.post(tokenUrl, body.toString(), { headers });

            if (response.status === 200 && response.data) {
                return {
                    ...response.data
                };
            }

            throw new NangoError('sentry_mcp_refresh_token_request_error');
        } catch (err) {
            throw new NangoError('sentry_mcp_refresh_token_request_error', stringifyError(err));
        }
    }
}

export default new ProviderClient();
