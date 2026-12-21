import { discoverAuthorizationServerMetadata, discoverOAuthProtectedResourceMetadata, refreshAuthorization } from '@modelcontextprotocol/client';
import { OAuthClientInformationSchema, OAuthMetadataSchema } from '@modelcontextprotocol/core';

import { assertSafeMcpOAuthUrl, getMcpOAuthSafeUndiciDispatcher } from '../services/proxy/outbound-policy.js';
import { NangoError } from '../utils/error.js';

import type { ServiceResponse } from '../models/Generic.js';
import type { FetchLike, OAuthClientInformation, OAuthMetadata, OAuthProtectedResourceMetadata, OAuthTokens } from '@modelcontextprotocol/client';
import type { LogContext, LogContextStateless } from '@nangohq/logs';
import type { DBConnectionDecrypted, OAuth2Credentials } from '@nangohq/types';

/**
 * The MCP SDK uses plain fetch by default, which skips the outbound URL policy.
 * Every SDK call in the MCP OAuth flow must receive this as its fetchFn.
 * Redirects stay manual: the SDK follows same-origin ones itself by calling this again for each hop.
 */
export const mcpOAuthFetch: FetchLike = async (url, init) => {
    await assertSafeMcpOAuthUrl(url.toString());
    return fetch(url, { ...init, redirect: 'manual', dispatcher: getMcpOAuthSafeUndiciDispatcher() } as RequestInit);
};

/**
 * Picks the client identification method following the MCP spec priority:
 * Client ID Metadata Documents (when the authorization server advertises support
 * and we can host the document at a public https URL) over Dynamic Client
 * Registration, with a static placeholder client as last resort.
 */
export function chooseMcpClientIdMethod(
    metadata: Pick<OAuthMetadata, 'registration_endpoint' | 'client_id_metadata_document_supported'>,
    cimdUrl: string | null
): 'cimd' | 'dcr' | 'static' {
    if (metadata.client_id_metadata_document_supported === true && cimdUrl) {
        return 'cimd';
    }
    if (metadata.registration_endpoint) {
        return 'dcr';
    }
    return 'static';
}

/**
 * Picks the token endpoint auth method to request during Dynamic Client Registration.
 * Stays a public client ('none') unless the authorization server advertises a list without it,
 * in which case it asks for a confidential client (some servers, e.g. Gong, reject 'none').
 */
export function chooseMcpTokenEndpointAuthMethod(
    metadata: Pick<OAuthMetadata, 'token_endpoint_auth_methods_supported'>
): 'none' | 'client_secret_basic' | 'client_secret_post' {
    const supported = metadata.token_endpoint_auth_methods_supported;
    if (!supported || supported.length === 0 || supported.includes('none')) {
        return 'none';
    }
    if (supported.includes('client_secret_basic')) {
        return 'client_secret_basic';
    }
    if (supported.includes('client_secret_post')) {
        return 'client_secret_post';
    }
    return 'none';
}

/**
 * Discovers OAuth scopes from server metadata, with preference for resource metadata scopes.
 * Used as a fallback only when the customer hasn't configured scopes explicitly -- a server's
 * advertised scopes_supported can include scopes this client isn't entitled to (e.g. admin-only
 * ones), so a customer-configured value always takes precedence over this.
 */
function discoverScopes(resourceMetadata?: OAuthProtectedResourceMetadata, metadata?: OAuthMetadata): string[] | undefined {
    const resourceScopes = resourceMetadata?.scopes_supported;
    const oauthScopes = metadata?.scopes_supported;
    const scopes = (resourceScopes?.length ? resourceScopes : oauthScopes) || [];
    return scopes.length > 0 ? scopes : undefined;
}

/**
 * MCP Generic OAuth metadata discovery utility
 * Implements RFC9728 (Protected Resource Metadata Discovery) + RFC8414 (Authorization Server Metadata Discovery)
 */
export async function discoverMcpMetadata(
    mcpServerUrl: string,
    logCtx: LogContext
): Promise<{ success: boolean; metadata?: OAuthMetadata; resourceMetadata?: OAuthProtectedResourceMetadata; scopes?: string[]; error?: string }> {
    try {
        await assertSafeMcpOAuthUrl(mcpServerUrl);

        // RFC9728 - Protected Resource Metadata Discovery
        let resourceMetadata: OAuthProtectedResourceMetadata | null = null;
        let authServerUrl = new URL('/', mcpServerUrl);

        try {
            resourceMetadata = await discoverOAuthProtectedResourceMetadata(mcpServerUrl, undefined, mcpOAuthFetch);

            if (resourceMetadata?.authorization_servers?.length && resourceMetadata.authorization_servers[0]) {
                await assertSafeMcpOAuthUrl(resourceMetadata.authorization_servers[0]);
                authServerUrl = new URL(resourceMetadata.authorization_servers[0]);
            }
        } catch {
            // RFC9728 resource metadata discovery is optional - if it fails,
            // we continue with the original MCP server URL as the authorization server
        }

        // RFC8414 - Authorization Server Metadata Discovery
        const metadata = await discoverAuthorizationServerMetadata(authServerUrl, { fetchFn: mcpOAuthFetch });
        if (!metadata) {
            throw new Error('Failed to discover OAuth authorization server metadata');
        }

        // Validate discovered OAuth endpoints for security
        const endpointsToValidate = [
            { name: 'authorization_endpoint', url: metadata.authorization_endpoint },
            { name: 'token_endpoint', url: metadata.token_endpoint }
        ];

        // Also validate resource server endpoints if present
        if (resourceMetadata?.authorization_servers) {
            resourceMetadata.authorization_servers.forEach((server: string, index: number) => {
                endpointsToValidate.push({ name: `authorization_server_${index}`, url: server });
            });
        }

        for (const endpoint of endpointsToValidate) {
            if (endpoint.url) {
                try {
                    await assertSafeMcpOAuthUrl(endpoint.url);
                } catch (err) {
                    const errorMsg = `Discovered ${endpoint.name} failed security validation: ${err instanceof Error ? err.message : String(err)}`;
                    void logCtx.error(errorMsg, { endpoint: endpoint.name, url: endpoint.url });
                    throw new Error(errorMsg);
                }
            }
        }

        if (metadata.registration_endpoint) {
            try {
                await assertSafeMcpOAuthUrl(metadata.registration_endpoint);
            } catch (err) {
                void logCtx.error('Discovered registration_endpoint failed security validation, ignoring it', {
                    url: metadata.registration_endpoint,
                    error: err instanceof Error ? err.message : String(err)
                });
                delete metadata.registration_endpoint;
            }
        }

        void logCtx.info('MCP metadata discovery successful', {
            tokenEndpoint: metadata.token_endpoint,
            authEndpoint: metadata.authorization_endpoint
        });

        const discoveredScopes = discoverScopes(resourceMetadata ?? undefined, metadata);

        return {
            success: true,
            metadata,
            ...(resourceMetadata && { resourceMetadata }),
            ...(discoveredScopes && { scopes: discoveredScopes })
        };
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        void logCtx.error('MCP metadata discovery failed', { error: errorMessage });
        return { success: false, error: errorMessage };
    }
}

/**
 * Refresh MCP_OAUTH2_GENERIC credentials using stored connectionConfig
 */
export async function refreshMcpGenericCredentials({
    connection,
    logCtx
}: {
    connection: DBConnectionDecrypted;
    logCtx: LogContextStateless;
}): Promise<ServiceResponse<OAuth2Credentials>> {
    const connectionConfig = connection.connection_config;
    if (!connectionConfig) {
        return { success: false, error: new NangoError('missing_connection_config'), response: null };
    }

    const metadataStr = connectionConfig['oauth_metadata'] as string;
    const clientInfoStr = connectionConfig['oauth_client_info'] as string;
    const resourceUrl = connectionConfig['oauth_resource_url'] as string;
    const mcpServerUrl = connectionConfig['mcp_server_url'] as string;

    if (!metadataStr || !clientInfoStr || !mcpServerUrl) {
        return {
            success: false,
            error: new NangoError('missing_oauth_metadata', {
                message: 'MCP_OAUTH2_GENERIC connection is missing required OAuth metadata. Please check the connection configuration.'
            }),
            response: null
        };
    }

    let metadata: OAuthMetadata;
    let clientInformation: OAuthClientInformation;
    try {
        metadata = OAuthMetadataSchema.parse(JSON.parse(metadataStr));
        clientInformation = OAuthClientInformationSchema.parse(JSON.parse(clientInfoStr));
    } catch (err) {
        void logCtx.error('Failed to parse/validate MCP_OAUTH2_GENERIC metadata', { error: String(err) });
        return {
            success: false,
            error: new NangoError('invalid_oauth_metadata', { error: String(err) }),
            response: null
        };
    }

    // Validate stored token endpoint for security
    if (metadata.token_endpoint) {
        try {
            await assertSafeMcpOAuthUrl(metadata.token_endpoint);
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : String(err);
            void logCtx.error('Stored token_endpoint failed security validation', {
                error: errorMessage,
                endpoint: metadata.token_endpoint
            });
            return {
                success: false,
                error: new NangoError('invalid_token_endpoint', {
                    message: `Token endpoint security validation failed: ${errorMessage}`
                }),
                response: null
            };
        }
    }

    // Validate current credentials
    const currentCredentials = connection.credentials as OAuth2Credentials;
    if (!currentCredentials || !currentCredentials.refresh_token) {
        return {
            success: false,
            error: new NangoError('missing_refresh_token'),
            response: null
        };
    }

    let resource: URL | undefined;
    if (resourceUrl) {
        try {
            resource = new URL(resourceUrl);
        } catch (err) {
            void logCtx.error('Failed to parse oauth_resource_url', { error: String(err), resourceUrl });
            return {
                success: false,
                error: new NangoError('invalid_oauth_metadata', { error: String(err) }),
                response: null
            };
        }
    }

    let tokens: OAuthTokens;
    try {
        tokens = await refreshAuthorization(mcpServerUrl, {
            metadata,
            clientInformation,
            refreshToken: currentCredentials.refresh_token,
            ...(resource && { resource }),
            fetchFn: mcpOAuthFetch
        });
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        return {
            success: false,
            error: new NangoError('refresh_token_external_error', { error: errorMessage }),
            response: null
        };
    }

    const refreshedCredentials: OAuth2Credentials = {
        type: 'OAUTH2',
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token || currentCredentials.refresh_token,
        expires_at: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : undefined,
        raw: tokens
    };

    return { success: true, error: null, response: refreshedCredentials };
}
