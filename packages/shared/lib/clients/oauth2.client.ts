import Boom from '@hapi/boom';
import { AuthorizationCode } from 'simple-oauth2';

import { redactHeaders } from '@nangohq/utils';

import { LogActionEnum } from '../models/Telemetry.js';
import connectionsManager from '../services/connection.service.js';
import { assertSafeOAuthUrl, getOAuthSafeHttpAgents } from '../services/proxy/outbound-policy.js';
import { assertOAuthUrlAllowed } from '../utils/connectionConfigValidation.js';
import { NangoError } from '../utils/error.js';
import errorManager, { ErrorSourceEnum } from '../utils/error.manager.js';
import { interpolateObjectValues, makeUrl } from '../utils/utils.js';

import type { ServiceResponse } from '../models/Generic.js';
import type { Config as ProviderConfig } from '../models/index.js';
import type { LogContextStateless } from '@nangohq/logs';
import type { DBConnectionDecrypted, OAuth2Credentials, Provider, ProviderCustom, ProviderOAuth2 } from '@nangohq/types';
import type { IncomingMessage } from 'node:http';
import type { AccessToken, ModuleOptions, WreckHttpOptions } from 'simple-oauth2';
import type { Merge } from 'type-fest';

// we specify these agents as getters so that they aren't cloned by simple-oauth2,
// because as agent objects grow during usage the clone operation becomes very slow.
// The OAuth safe agents pin the policy-validated IP so the connected address matches what was checked.
const agentConfig = {
    get http() {
        return getOAuthSafeHttpAgents().httpAgent;
    },
    get https() {
        return getOAuthSafeHttpAgents().httpsAgent;
    },
    get httpsAllowUnauthorized() {
        return getOAuthSafeHttpAgents().httpsAgent;
    }
};

// Zoho's token_url builds accounts.zoho.<extension>, but Canada's accounts server is accounts.zohocloud.ca
// (accounts.zoho.ca doesn't exist), so refreshes for Canadian connections need the host swapped.
const tokenHostOverrides = new Map([['accounts.zoho.ca', 'accounts.zohocloud.ca']]);

/**
 * Splits a URL into the host and path simple-oauth2 takes. simple-oauth2 joins them again with `new URL(path, host)`,
 * which can't round-trip a path starting with `//`, so such a URL is refused.
 */
function toSimpleOAuth2Endpoint(url: URL): { host: string; path: string } {
    if (url.pathname.startsWith('//')) {
        throw new NangoError('provider_host_not_allowed', { host: url.host });
    }
    return { host: url.origin, path: url.pathname };
}

export function getSimpleOAuth2ClientConfig(
    providerConfig: ProviderConfig,
    provider: Provider,
    connectionConfig: Record<string, string>
): Merge<ModuleOptions, { http: WreckHttpOptions }> {
    const templateTokenUrl = typeof provider.token_url === 'string' ? provider.token_url : (provider.token_url!['OAUTH2'] as string);

    let tokenUrl: URL;
    let isPlaceholderTokenUrl = false;
    try {
        tokenUrl = makeUrl(templateTokenUrl, connectionConfig, provider.token_url_skip_encode);
    } catch {
        // fallback to placeholder URL if interpolation fails
        // this can happen when token_url is not yet available (e.g., waiting for redirect_uri_metadata)
        tokenUrl = new URL('https://placeholder.invalid');
        isPlaceholderTokenUrl = true;
    }

    const tokenHostOverride = tokenHostOverrides.get(tokenUrl.host);
    if (tokenHostOverride) {
        tokenUrl.host = tokenHostOverride;
    }

    // The client secret is sent to the token URL, so it must be one of the provider's hosts.
    if (!isPlaceholderTokenUrl) {
        assertOAuthUrlAllowed(provider, providerConfig, tokenUrl);
    }

    const headers = { 'User-Agent': 'Nango' };

    const authConfig = provider as ProviderOAuth2;

    const tokenEndpoint = toSimpleOAuth2Endpoint(tokenUrl);
    const authSection: any = {
        tokenHost: tokenEndpoint.host,
        tokenPath: tokenEndpoint.path
    };

    if (provider.authorization_url) {
        const authorizeUrl = makeUrl(provider.authorization_url, connectionConfig, provider.authorization_url_skip_encode);
        assertOAuthUrlAllowed(provider, providerConfig, authorizeUrl);
        const authorizeEndpoint = toSimpleOAuth2Endpoint(authorizeUrl);
        authSection.authorizeHost = authorizeEndpoint.host;
        authSection.authorizePath = authorizeEndpoint.path;
    }

    // public clients send no secret. simple-oauth2 always writes one in body mode, so it's written to client_id instead.
    const isPublicClient = authConfig.token_request_auth_method === 'none';
    const secret = authConfig.token_request_auth_method === 'private_key_jwt' ? '' : providerConfig.oauth_client_secret;

    return {
        client: isPublicClient
            ? { id: providerConfig.oauth_client_id, secret: providerConfig.oauth_client_id, secretParamName: 'client_id' }
            : {
                  id: providerConfig.oauth_client_id,
                  secret
              },
        http: {
            headers,
            // @ts-expect-error agents are not specified in the types, but are available as an option
            agents: agentConfig
        },
        auth: authSection,
        options: {
            authorizationMethod: isPublicClient ? 'body' : authConfig.authorization_method || 'body',
            bodyFormat: authConfig.body_format === 'json' ? 'json' : 'form',
            // @ts-expect-error seems unused ?
            scopeSeparator: provider.scope_separator || ' '
        }
    };
}

export async function getFreshOAuth2Credentials({
    connection,
    config,
    provider,
    logCtx
}: {
    connection: DBConnectionDecrypted;
    config: ProviderConfig;
    provider: ProviderOAuth2 | ProviderCustom;
    logCtx: LogContextStateless;
}): Promise<ServiceResponse<OAuth2Credentials>> {
    const credentials = connection.credentials as OAuth2Credentials;
    if (credentials.config_override && credentials.config_override.client_id && credentials.config_override.client_secret) {
        config = {
            ...config,
            oauth_client_id: credentials.config_override.client_id,
            oauth_client_secret: credentials.config_override.client_secret
        };
    } else if (credentials.config_override?.client_id && provider.auth_mode === 'OAUTH2' && provider.token_request_auth_method === 'none') {
        config = { ...config, oauth_client_id: credentials.config_override.client_id };
    }
    const simpleOAuth2ClientConfig = getSimpleOAuth2ClientConfig(config, provider, connection.connection_config);
    if (provider.token_request_auth_method === 'basic') {
        const headers = {
            ...simpleOAuth2ClientConfig.http?.headers,
            Authorization: 'Basic ' + Buffer.from(config.oauth_client_id + ':' + config.oauth_client_secret).toString('base64')
        };
        simpleOAuth2ClientConfig.http.headers = headers;
    }
    const client = new AuthorizationCode(simpleOAuth2ClientConfig);
    const tokenSource = provider.auth_mode === 'CUSTOM' ? connection.connection_config['userCredentials'] : credentials;
    // handle situation where userCredentials is not present
    if (!tokenSource) {
        return { success: false, error: new NangoError('no_user_credentials'), response: null };
    }
    const oldAccessToken = client.createToken({
        access_token: tokenSource.access_token,
        expires_at: tokenSource.expires_at,
        refresh_token: tokenSource.refresh_token
    });

    let additionalParams = {};
    if (provider.refresh_params) {
        additionalParams = interpolateObjectValues(provider.refresh_params, connection.connection_config);
    } else if (provider.token_params) {
        additionalParams = interpolateObjectValues(provider.token_params, connection.connection_config);
    }

    let rawNewAccessToken: AccessToken;
    const createdAt = new Date();
    const url = `${simpleOAuth2ClientConfig.auth.tokenHost}${simpleOAuth2ClientConfig.auth.tokenPath}`;

    try {
        await assertSafeOAuthUrl(url);
    } catch (err) {
        const nangoErr = new NangoError('refresh_token_external_error', { message: err instanceof Error ? err.message : 'Outbound URL blocked by policy' });
        void logCtx.http(`POST ${url}`, {
            level: 'error',
            createdAt,
            request: { method: 'POST', url, headers: {} },
            response: undefined,
            error: err
        });
        errorManager.report(nangoErr.message, {
            environmentId: connection.environment_id,
            source: ErrorSourceEnum.CUSTOMER,
            operation: LogActionEnum.AUTH,
            metadata: {
                connectionId: connection.id,
                configId: config.id
            }
        });
        return { success: false, error: nangoErr, response: null };
    }

    try {
        rawNewAccessToken = await oldAccessToken.refresh(additionalParams);
        void logCtx.http(`POST ${url}`, {
            createdAt,
            request: {
                method: 'POST',
                url,
                headers: redactHeaders({ headers: simpleOAuth2ClientConfig.http.headers, valuesToFilter: [config.oauth_client_secret] })
            },
            response: { code: 200, headers: {} }
        });
    } catch (err) {
        let nangoErr: NangoError;
        if (Boom.isBoom(err)) {
            const data: unknown = err.data;
            const rawPayload = data && typeof data === 'object' && 'payload' in data ? data.payload : undefined;
            // When the body can't be read, e.g. a provider's HTML error page, wreck throws its own 406 but keeps the provider's response on `res`.
            const providerResponse = data && typeof data === 'object' && 'res' in data ? (data.res as IncomingMessage | undefined) : undefined;
            const statusCode = providerResponse?.statusCode ?? err.output.statusCode;
            const contentType = providerResponse?.headers?.['content-type'];
            const body = rawPayload instanceof Buffer ? rawPayload.toString() : rawPayload;
            const responseSummary = providerResponse ? ` (HTTP ${statusCode}${contentType ? `, ${contentType}` : ''})` : '';
            const errorPayload = body || `${err.message}${responseSummary}`;
            const payload = {
                dataMessage: errorPayload
            };
            void logCtx.http(`POST ${url}`, {
                level: 'error',
                createdAt,
                request: {
                    method: 'POST',
                    url,
                    headers: redactHeaders({ headers: simpleOAuth2ClientConfig.http.headers, valuesToFilter: [config.oauth_client_secret] })
                },
                response: { code: statusCode, headers: contentType ? { 'content-type': contentType } : {} },
                meta: { body: errorPayload }
            });
            nangoErr = new NangoError(`refresh_token_external_error`, payload);
        } else {
            void logCtx.http(`POST ${url}`, {
                level: 'error',
                createdAt,
                request: { method: 'POST', url, headers: {} },
                response: undefined,
                error: err
            });
            nangoErr = new NangoError(`refresh_token_external_error`, { message: err instanceof Error ? err.message : 'unknown Error' });
        }

        errorManager.report(nangoErr.message, {
            environmentId: connection.environment_id,
            source: ErrorSourceEnum.CUSTOMER,
            operation: LogActionEnum.AUTH,
            metadata: {
                connectionId: connection.id,
                configId: config.id
            }
        });

        return { success: false, error: nangoErr, response: null };
    }

    let newCredentials: OAuth2Credentials;
    try {
        newCredentials = connectionsManager.parseRawCredentials(rawNewAccessToken.token, 'OAUTH2', provider) as OAuth2Credentials;

        if (!newCredentials.refresh_token && credentials.refresh_token != null) {
            newCredentials.refresh_token = credentials.refresh_token;
        }

        if (credentials.config_override && credentials.config_override.client_id && credentials.config_override.client_secret) {
            newCredentials.config_override = {
                client_id: credentials.config_override.client_id,
                client_secret: credentials.config_override.client_secret
            };
        } else if (credentials.config_override?.client_id && provider.auth_mode === 'OAUTH2' && provider.token_request_auth_method === 'none') {
            newCredentials.config_override = { client_id: credentials.config_override.client_id };
        }

        return { success: true, error: null, response: newCredentials };
    } catch (err) {
        const error = new NangoError(`refresh_token_parsing_error`, { cause: err });
        errorManager.report(error.message, {
            environmentId: connection.environment_id,
            source: ErrorSourceEnum.CUSTOMER,
            operation: LogActionEnum.AUTH,
            metadata: {
                connectionId: connection.id,
                configId: config.id
            }
        });
        return { success: false, error, response: null };
    }
}
