import * as crypto from 'node:crypto';

import {
    exchangeAuthorization,
    IssuerMismatchError,
    registerClient,
    startAuthorization,
    validateAuthorizationResponseIssuer
} from '@modelcontextprotocol/client';
import { OAuthMetadataSchema } from '@modelcontextprotocol/core';
import simpleOauth2 from 'simple-oauth2';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { defaultOperationExpiration, endUserToMeta, logContextGetter } from '@nangohq/logs';
import {
    accountService,
    assertOAuthUrlAllowed,
    assertSafeOAuthUrl,
    configService,
    ConnectionCreationCappedError,
    connectionService,
    environmentService,
    errorManager,
    ErrorSourceEnum,
    extractValueByPath,
    findDisallowedProviderMetadata,
    genericMcpClient,
    getConnectionConfig,
    getConnectionMetadata,
    getGlobalClientMetadataDocumentUrl,
    getProvider,
    hmacService,
    interpolateObjectValues,
    interpolateStringFromObject,
    LogActionEnum,
    makeUrl,
    oauth2Client,
    providerClientManager,
    syncEndUserToConnection,
    validateCallerConnectionConfig
} from '@nangohq/shared';
import { basePublicUrl, errorToObject, metrics, stringifyError } from '@nangohq/utils';

import { OAuth1Client } from '../clients/oauth1.client.js';
import publisher from '../clients/publisher.client.js';
import { noteConnectionUpsert, oauthAuthType, recordConnectionCreated } from '../hooks/auditConnection.js';
import { handleValidateConnectionFailure, validateConnection } from '../hooks/connection/on/validate-connection.js';
import {
    connectionCreated as connectionCreatedHook,
    connectionCreationFailed as connectionCreationFailedHook,
    prepareConnectionCreatedWebhook,
    testConnectionCredentials
} from '../hooks/hooks.js';
import { getConnectSession } from '../services/connectSession.service.js';
import oAuthSessionService from '../services/oauth-session.service.js';
import { requireEnvironment } from '../utils/asyncWrapper.js';
import { errorRestrictConnectionId, isIntegrationAllowed, resolveOutboundWebhookUrlOverride } from '../utils/auth.js';
import { hmacCheck } from '../utils/hmac.js';
import { authHtml } from '../utils/html.js';
import { normalizeHeaderTag, SEC_FETCH_DEST_VALUES, SEC_FETCH_MODE_VALUES, SEC_FETCH_SITE_VALUES } from '../utils/secFetch.js';
import {
    getAdditionalAuthorizationParams,
    getConnectionMetadataFromCallbackRequest,
    mergeIntegrationConfigIntoConnectionConfig,
    missesInterpolationParam,
    missesInterpolationParamInObject
} from '../utils/utils.js';
import * as WSErrBuilder from '../utils/web-socket-error.js';

import type { ConnectSessionAndEndUser } from '../services/connectSession.service.js';
import type { RequestLocals } from '../utils/express.js';
import type { OAuthClientInformation, OAuthClientMetadata, OAuthTokens } from '@modelcontextprotocol/client';
import type { LogContext } from '@nangohq/logs';
import type { Config, Config as ProviderConfig } from '@nangohq/shared';
import type {
    AuthOperationType,
    ConnectionConfig,
    ConnectionUpsertResponse,
    DBEnvironment,
    DBTeam,
    InstallPluginCredentials,
    InternalEndUser,
    OAuth1RequestTokenResult,
    OAuth2Credentials,
    OAuthSession,
    Provider,
    ProviderCustom,
    ProviderGithubApp,
    ProviderInstallPlugin,
    ProviderMcpOAUTH2,
    ProviderMcpOAuth2Generic,
    ProviderOAuth2
} from '@nangohq/types';
import type { NextFunction, Request, Response } from 'express';

class MalformedAuthorizationResponseIssuerError extends Error {
    constructor() {
        super('The OAuth authorization response issuer could not be verified.');
        this.name = 'MalformedAuthorizationResponseIssuerError';
    }
}

class OAuthController {
    public async oauthRequest(req: Request, res: Response<any, RequestLocals>, _next: NextFunction) {
        const { account, connectSession } = res.locals;
        const environment = requireEnvironment(req, res);
        if (!environment) {
            return;
        }
        const environmentId = environment.id;
        const { providerConfigKey } = req.params;
        const receivedConnectionId = req.query['connection_id'] as string | undefined;
        let connectionId = receivedConnectionId || connectionService.generateConnectionId();
        const wsClientId = req.query['ws_client_id'] as string | undefined;
        let userScope = req.query['user_scope'] as string | undefined;
        const isConnectSession = res.locals['authType'] === 'connectSession';

        if (isConnectSession && receivedConnectionId) {
            errorRestrictConnectionId(res);
            return;
        }

        let logCtx: LogContext | undefined;

        try {
            logCtx =
                isConnectSession && connectSession.operationId
                    ? logContextGetter.get({ id: connectSession.operationId, accountId: account.id })
                    : await logContextGetter.create(
                          {
                              operation: { type: 'auth', action: 'create_connection' },
                              meta: { authType: 'oauth', connectSession: endUserToMeta(res.locals.endUser) },
                              expiresAt: defaultOperationExpiration.auth()
                          },
                          { account, environment }
                      );

            const callbackUrl = await environmentService.getOauthCallbackUrl(environmentId);
            let connectionConfig = req.query['params'] != null ? getConnectionConfig(req.query['params']) : {};
            let authorizationParams = req.query['authorization_params'] != null ? getAdditionalAuthorizationParams(req.query['authorization_params']) : {};
            const overrideCredentials = req.query['credentials'] != null ? getAdditionalAuthorizationParams(req.query['credentials']) : {};

            if (providerConfigKey == null) {
                const error = WSErrBuilder.MissingProviderConfigKey();
                void logCtx.error(error.message);
                await logCtx.failed();

                await publisher.notifyErr(res, wsClientId, providerConfigKey, receivedConnectionId, error);
                return;
            }

            if (environment.hmac_enabled && !isConnectSession) {
                const hmac = req.query['hmac'] as string | undefined;
                if (!hmac) {
                    const error = WSErrBuilder.MissingHmac();
                    void logCtx.error(error.message);
                    await logCtx.failed();

                    await publisher.notifyErr(res, wsClientId, providerConfigKey, receivedConnectionId, error);
                    return;
                }

                const verified = hmacService.verify({ receivedDigest: hmac, environment, values: [providerConfigKey, receivedConnectionId] });
                if (!verified) {
                    const error = WSErrBuilder.InvalidHmac();
                    void logCtx.error(error.message);
                    await logCtx.failed();

                    await publisher.notifyErr(res, wsClientId, providerConfigKey, receivedConnectionId, error);
                    return;
                }
            }

            void logCtx.info('Authorization URL request from the client');

            const config = await configService.getProviderConfig(providerConfigKey, environmentId);

            if (config == null) {
                const error = WSErrBuilder.UnknownProviderConfigKey(providerConfigKey);
                void logCtx.error(error.message);
                await logCtx.failed();

                await publisher.notifyErr(res, wsClientId, providerConfigKey, connectionId, error);
                return;
            }

            await logCtx.enrichOperation({ integrationId: config.id!, integrationName: config.unique_key, providerName: config.provider });

            const provider = getProvider(config.provider);
            if (!provider) {
                const error = WSErrBuilder.UnknownProviderTemplate(config.provider);
                void logCtx.error(error.message);
                await logCtx.failed();

                await publisher.notifyErr(res, wsClientId, providerConfigKey, connectionId, error);
                return;
            }

            if (!(await isIntegrationAllowed({ config, res, logCtx }))) {
                return;
            }

            // Caller params can reach the OAuth2 authorization and token URL hosts, where the client secret is sent.
            // Hold those fields to the provider's schema.
            if (provider.auth_mode === 'OAUTH2') {
                const callerConfig = validateCallerConnectionConfig(provider, config, connectionConfig);
                if (callerConfig.errors.length > 0) {
                    const error = WSErrBuilder.InvalidConnectionConfigValues(callerConfig.errors);
                    void logCtx.error(error.message, { errors: callerConfig.errors });
                    await logCtx.failed();

                    await publisher.notifyErr(res, wsClientId, providerConfigKey, connectionId, error);
                    return;
                }
                connectionConfig = callerConfig.connectionConfig;
            }

            if (isConnectSession) {
                // Session token always win
                const defaults = connectSession.integrationsConfigDefaults?.[config.unique_key];
                userScope = defaults?.user_scopes || undefined;

                // Reconnect mechanism
                if (connectSession.connectionId) {
                    const connection = await connectionService.getConnectionById(connectSession.connectionId);
                    if (!connection) {
                        void logCtx.error('Invalid connection');
                        await logCtx.failed();
                        res.status(400).send({ error: { code: 'invalid_connection' } });
                        return;
                    }
                    connectionId = connection?.connection_id;
                }
                if (defaults?.authorization_params) {
                    authorizationParams = defaults.authorization_params;
                }

                if (defaults?.connectionConfig) {
                    Object.assign(connectionConfig, defaults.connectionConfig);
                }
            }

            mergeIntegrationConfigIntoConnectionConfig(provider, config.custom, connectionConfig);

            const session: OAuthSession = {
                providerConfigKey: providerConfigKey,
                provider: config.provider,
                connectionId,
                callbackUrl: callbackUrl,
                authMode: provider.auth_mode,
                codeVerifier: crypto.randomBytes(24).toString('hex'),
                id: crypto.randomUUID(),
                connectSessionId: connectSession ? connectSession.id : null,
                connectionConfig,
                webhookUrlOverride: resolveOutboundWebhookUrlOverride({ connectSession: isConnectSession ? connectSession : undefined }),
                environmentId,
                webSocketClientId: wsClientId,
                activityLogId: logCtx.id,
                requestTokenSecret: null,
                createdAt: new Date(),
                updatedAt: new Date()
            };

            if (userScope) {
                session.connectionConfig['user_scope'] = userScope;
            }

            // certain providers need the credentials to be specified in the config
            if (overrideCredentials && (overrideCredentials['oauth_client_id_override'] || overrideCredentials['oauth_client_secret_override'])) {
                if (overrideCredentials['oauth_client_id_override']) {
                    config.oauth_client_id = overrideCredentials['oauth_client_id_override'];

                    session.connectionConfig = {
                        ...session.connectionConfig,
                        oauth_client_id_override: config.oauth_client_id
                    };
                }
                if (overrideCredentials['oauth_client_secret_override']) {
                    config.oauth_client_secret = overrideCredentials['oauth_client_secret_override'];

                    session.connectionConfig = {
                        ...session.connectionConfig,
                        oauth_client_secret_override: config.oauth_client_secret
                    };
                }

                if (overrideCredentials['oauth_refresh_token_override']) {
                    session.connectionConfig = {
                        ...session.connectionConfig,
                        oauth_refresh_token_override: overrideCredentials['oauth_refresh_token_override']
                    };
                }

                const obfuscatedClientSecret = config.oauth_client_secret ? config.oauth_client_secret.slice(0, 4) + '***' : '';

                void logCtx.info('Credentials override', {
                    oauth_client_id: config.oauth_client_id,
                    oauth_client_secret: obfuscatedClientSecret
                });
            }

            if (isConnectSession) {
                const defaults = connectSession.integrationsConfigDefaults?.[config.unique_key];
                if (defaults?.connectionConfig?.oauth_scopes_override) {
                    config.oauth_scopes = defaults?.connectionConfig.oauth_scopes_override;
                }
            } else if (connectionConfig['oauth_scopes_override']) {
                config.oauth_scopes = connectionConfig['oauth_scopes_override'];
            }

            if (
                provider.auth_mode !== 'APP' &&
                provider.auth_mode !== 'MCP_OAUTH2_GENERIC' &&
                provider.auth_mode !== 'INSTALL_PLUGIN' &&
                (config.oauth_client_id == null ||
                    (config.oauth_client_secret == null && !(provider.auth_mode === 'OAUTH2' && provider.token_request_auth_method === 'none')))
            ) {
                const error = WSErrBuilder.InvalidProviderConfig(providerConfigKey);
                void logCtx.error(error.message);
                await logCtx.failed();

                await publisher.notifyErr(res, wsClientId, providerConfigKey, connectionId, error);
                return;
            }

            if (provider.auth_mode === 'OAUTH2' && provider.installation !== 'outbound') {
                await this.oauth2Request({
                    provider: provider as ProviderOAuth2,
                    providerConfig: config,
                    session,
                    req,
                    res,
                    connectionConfig,
                    authorizationParams,
                    callbackUrl,
                    userScope,
                    logCtx
                });
                return;
            } else if (provider.auth_mode === 'APP' || provider.auth_mode === 'CUSTOM') {
                await this.appRequest(provider, config, session, req, res, authorizationParams, logCtx);
                return;
            } else if (provider.auth_mode === 'MCP_OAUTH2') {
                await this.mcpOauth2Request({ provider: provider as ProviderMcpOAUTH2, config, session, req, res, connectionConfig, callbackUrl, logCtx });
                return;
            } else if (provider.auth_mode === 'MCP_OAUTH2_GENERIC') {
                await this.mcpGenericRequest({
                    provider: provider as ProviderMcpOAuth2Generic,
                    config,
                    session,
                    req,
                    res,
                    connectionConfig,
                    callbackUrl,
                    environment,
                    logCtx
                });
                return;
            } else if (provider.auth_mode === 'OAUTH1') {
                await this.oauth1Request(provider, config, session, res, callbackUrl, logCtx);
                return;
            } else if (provider.auth_mode === 'INSTALL_PLUGIN') {
                await this.installPluginRequest(config, session, res, logCtx);
                return;
            }

            const error = WSErrBuilder.UnknownAuthMode(provider.auth_mode);
            void logCtx.error(error.message);
            await logCtx.failed();

            await publisher.notifyErr(res, wsClientId, providerConfigKey, connectionId, error);
            return;
        } catch (err) {
            const prettyError = stringifyError(err, { pretty: true });
            const error = WSErrBuilder.UnknownError();
            if (logCtx) {
                void logCtx.error(error.message, { error: err });
                await logCtx.failed();
            }

            errorManager.report(err, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.AUTH,
                environmentId,
                metadata: { providerConfigKey, connectionId }
            });

            return publisher.notifyErr(res, wsClientId, providerConfigKey, receivedConnectionId, WSErrBuilder.UnknownError(prettyError));
        }
    }

    public async oauth2RequestCC(req: Request, res: Response<any, RequestLocals>, next: NextFunction) {
        const { account, connectSession } = res.locals;
        const environment = requireEnvironment(req, res);
        if (!environment) {
            return;
        }
        const { providerConfigKey } = req.params;
        const receivedConnectionId = req.query['connection_id'] as string | undefined;
        let connectionId = receivedConnectionId || connectionService.generateConnectionId();
        let connectionConfig: ConnectionConfig = req.query['params'] != null ? getConnectionConfig(req.query['params']) : {};
        const body = req.body;
        const isConnectSession = res.locals['authType'] === 'connectSession';
        // Hoisted so both the upsert and the failure hook honor the session-set per-connection overrides.
        const webhookUrlOverride = resolveOutboundWebhookUrlOverride({ connectSession: isConnectSession ? connectSession : undefined });

        if (!body.client_id) {
            errorManager.errRes(res, 'missing_client_id');

            return;
        }

        if (!body.client_secret && !body.client_private_key) {
            errorManager.errRes(res, 'missing_client_secret');

            return;
        }

        const { client_id, client_secret, client_certificate, client_private_key }: Record<string, string | undefined> = body;

        if (isConnectSession && receivedConnectionId) {
            errorRestrictConnectionId(res);
            return;
        }

        let logCtx: LogContext | undefined;
        let config: ProviderConfig | null = null;

        try {
            logCtx =
                isConnectSession && connectSession.operationId
                    ? logContextGetter.get({ id: connectSession.operationId, accountId: account.id })
                    : await logContextGetter.create(
                          {
                              operation: { type: 'auth', action: 'create_connection' },
                              meta: { authType: 'oauth2CC', connectSession: endUserToMeta(res.locals.endUser) },
                              expiresAt: defaultOperationExpiration.auth()
                          },
                          { account, environment }
                      );

            if (!providerConfigKey) {
                errorManager.errRes(res, 'missing_connection');

                return;
            }

            if (!isConnectSession) {
                const hmac = req.query['hmac'] as string | undefined;

                const checked = await hmacCheck({ environment, logCtx, providerConfigKey, connectionId, hmac, res });
                if (!checked) {
                    return;
                }
            }

            config = await configService.getProviderConfig(providerConfigKey, environment.id);
            if (!config) {
                void logCtx.error('Unknown provider config');
                await logCtx.failed();

                errorManager.errRes(res, 'unknown_provider_config');

                return;
            }

            const provider = getProvider(config.provider);
            if (!provider) {
                void logCtx.error('Unknown provider');
                await logCtx.failed();
                res.status(404).send({ error: { code: 'unknown_provider_template' } });
                return;
            }

            const tokenUrl = typeof provider.token_url === 'string' ? provider.token_url : (provider.token_url?.['OAUTH2'] as string);

            if (provider.auth_mode !== 'OAUTH2_CC') {
                void logCtx.error('Provider does not support OAuth2 client credentials creation', { provider: config.provider });
                await logCtx.failed();

                errorManager.errRes(res, 'invalid_auth_mode');

                return;
            }

            if (!(await isIntegrationAllowed({ config, res, logCtx }))) {
                return;
            }

            if (isConnectSession) {
                const defaults = connectSession.integrationsConfigDefaults?.[config.unique_key];

                // Reconnect mechanism
                if (connectSession.connectionId) {
                    const connection = await connectionService.getConnectionById(connectSession.connectionId);
                    if (!connection) {
                        void logCtx.error('Invalid connection');
                        await logCtx.failed();
                        res.status(400).send({ error: { code: 'invalid_connection' } });
                        return;
                    }
                    connectionId = connection?.connection_id;
                }

                if (defaults?.authorization_params) {
                    connectionConfig['authorization_params'] = defaults.authorization_params;
                }
                if (defaults?.connectionConfig) {
                    Object.assign(connectionConfig, defaults.connectionConfig);
                }
            }

            if (config.oauth_scopes && !connectionConfig['oauth_scopes']) {
                connectionConfig['oauth_scopes'] = config.oauth_scopes;
            }

            if (missesInterpolationParam(tokenUrl, connectionConfig)) {
                const error = WSErrBuilder.InvalidConnectionConfig(tokenUrl, JSON.stringify(connectionConfig));
                void logCtx.error(error.message, { connectionConfig });
                await logCtx.failed();

                errorManager.errRes(res, error.message);
                return;
            }

            await logCtx.enrichOperation({ integrationId: config.id!, integrationName: config.unique_key, providerName: config.provider });

            const {
                success,
                error,
                response: credentials
            } = await connectionService.getOauthClientCredentials({
                provider: provider as ProviderOAuth2,
                client_id,
                client_secret,
                connectionConfig,
                logCtx,
                client_certificate,
                client_private_key
            });

            if (!success || !credentials) {
                void logCtx.error('Error during OAuth2 client credentials creation', { error, provider: config.provider });
                await logCtx.failed();

                errorManager.errResFromNangoErr(res, error);

                return;
            }

            const tokenMetadata = getConnectionMetadata(credentials.raw, provider, 'token_response_metadata');

            connectionConfig = { ...connectionConfig, ...tokenMetadata };

            const queueCreatedWebhook = await prepareConnectionCreatedWebhook({
                account,
                environment,
                providerConfig: config,
                auth_mode: 'OAUTH2_CC',
                endUser: res.locals.endUser
            });
            const upsertParams: Parameters<typeof connectionService.upsertConnection>[1] = {
                connectionId,
                providerConfigKey,
                parsedRawCredentials: credentials,
                connectionConfig,
                webhookUrlOverride,
                environmentId: environment.id,
                tags: connectSession?.tags
            };
            const [updatedConnection] = await db.knex.transaction(async (trx) => {
                const upserted = await connectionService.upsertConnection(trx, upsertParams);
                await queueCreatedWebhook?.(trx, upserted);
                return upserted;
            });

            if (!updatedConnection) {
                res.status(500).send({ error: { code: 'server_error', message: 'failed to create connection' } });
                void logCtx.error('Failed to create connection');
                await logCtx.failed();
                return;
            }

            const customValidationResponse = await validateConnection({
                connection: updatedConnection.connection,
                config,
                account,
                environment,
                logCtx
            });

            if (customValidationResponse.isErr()) {
                void logCtx.error('Connection failed custom validation', { error: customValidationResponse.error });

                const message = await handleValidateConnectionFailure({
                    operation: updatedConnection.operation,
                    connection: updatedConnection.connection,
                    config,
                    account,
                    environment,
                    provider,
                    error: customValidationResponse.error,
                    logCtx
                });

                await logCtx.failed();

                if (res) {
                    res.status(400).send({
                        error: {
                            code: 'connection_validation_failed',
                            message
                        }
                    });
                }
                return;
            }

            if (isConnectSession) {
                await syncEndUserToConnection(db.knex, { connectSession, connection: updatedConnection.connection, account, environment });
            }

            await logCtx.enrichOperation({ connectionId: updatedConnection.connection.id, connectionName: updatedConnection.connection.connection_id });
            void logCtx.info('OAuth2 client credentials creation was successful');
            await logCtx.success();
            noteConnectionUpsert(req, {
                operation: updatedConnection.operation,
                connectionId: updatedConnection.connection.connection_id,
                providerConfigKey: updatedConnection.connection.provider_config_key,
                account: { id: account.id, uuid: account.uuid },
                environment: { uuid: environment.uuid, name: environment.name },
                endUser: res.locals.endUser
            });

            void connectionCreatedHook(
                {
                    connection: updatedConnection.connection,
                    environment,
                    account,
                    auth_mode: 'OAUTH2_CC',
                    operation: updatedConnection.operation,
                    endUser: res.locals.endUser
                },
                account,
                config,
                logContextGetter,
                { webhookQueued: Boolean(queueCreatedWebhook) }
            );

            metrics.increment(metrics.Types.AUTH_SUCCESS, 1, {
                auth_mode: provider.auth_mode,
                provider: config.provider,
                providerConfigKey: config.unique_key,
                environmentId: environment.id
            });

            res.status(200).send({ providerConfigKey: providerConfigKey, connectionId: connectionId });
        } catch (err) {
            const prettyError = stringifyError(err, { pretty: true });

            void connectionCreationFailedHook(
                {
                    connection: { connection_id: receivedConnectionId!, provider_config_key: providerConfigKey!, webhook_url_override: webhookUrlOverride },
                    environment,
                    account,
                    auth_mode: 'OAUTH2_CC',
                    error: {
                        type: 'unknown',
                        description: `Error during Unauth create: ${prettyError}`
                    },
                    operation: 'unknown'
                },
                account
            );
            if (logCtx) {
                void logCtx.error('Error during OAuth2 client credentials creation', { error: err });
                await logCtx.failed();
            }

            errorManager.report(err, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.AUTH,
                environmentId: environment.id,
                metadata: {
                    providerConfigKey,
                    connectionId: receivedConnectionId
                }
            });

            metrics.increment(metrics.Types.AUTH_FAILURE, 1, {
                auth_mode: 'OAUTH2_CC',
                ...(config ? { provider: config.provider, providerConfigKey: config.unique_key } : {}),
                environmentId: environment.id
            });

            if (err instanceof ConnectionCreationCappedError) {
                res.status(err.status).send({ error: { code: 'resource_capped', message: err.message } });
                return;
            }
            next(err);
        }
    }

    private async oauth2Request({
        provider,
        providerConfig,
        session,
        req,
        res,
        connectionConfig,
        authorizationParams,
        callbackUrl,
        userScope,
        logCtx
    }: {
        provider: ProviderOAuth2;
        providerConfig: ProviderConfig;
        session: OAuthSession;
        req: Request;
        res: Response;
        connectionConfig: Record<string, string>;
        authorizationParams: Record<string, string | undefined>;
        callbackUrl: string;
        userScope?: string | undefined;
        logCtx: LogContext;
    }) {
        const channel = session.webSocketClientId;
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;

        try {
            const passedInterpolationCheck = await this.passesInterpolationParamsCheck({
                provider,
                connectionConfig,
                logCtx,
                channel,
                providerConfigKey,
                connectionId,
                res
            });
            if (!passedInterpolationCheck) {
                return;
            }

            if (
                provider.token_params == undefined ||
                provider.token_params.grant_type == undefined ||
                provider.token_params.grant_type == 'authorization_code'
            ) {
                let allAuthParams: Record<string, string | undefined> = interpolateObjectValues(provider.authorization_params || {}, connectionConfig);

                // We always implement PKCE, no matter whether the server requires it or not,
                // unless it has been explicitly turned off for this template
                if (!provider.disable_pkce) {
                    const h = crypto
                        .createHash('sha256')
                        .update(session.codeVerifier!)
                        .digest('base64')
                        .replace(/\+/g, '-')
                        .replace(/\//g, '_')
                        .replace(/=+$/, '');
                    allAuthParams['code_challenge'] = h;
                    allAuthParams['code_challenge_method'] = 'S256';
                }

                if (providerConfig.provider === 'slack' && userScope) {
                    allAuthParams['user_scope'] = userScope;
                }

                allAuthParams = { ...allAuthParams, ...authorizationParams }; // Auth params submitted in the request take precedence over the ones defined in the template (including if they are undefined).
                // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
                Object.keys(allAuthParams).forEach((key) => (allAuthParams[key] === undefined ? delete allAuthParams[key] : {})); // Remove undefined values.

                await oAuthSessionService.create(session);

                const simpleOAuthClient = new simpleOauth2.AuthorizationCode(
                    oauth2Client.getSimpleOAuth2ClientConfig(providerConfig, provider, connectionConfig)
                );

                const scopeSeparator = provider.scope_separator || ' ';
                const scopes = providerConfig.oauth_scopes ? providerConfig.oauth_scopes.split(',').join(scopeSeparator) : '';

                let authorizationUri = simpleOAuthClient.authorizeURL({
                    redirect_uri: callbackUrl,
                    scope: scopes,
                    state: session.id,
                    ...allAuthParams
                });

                if (provider?.authorization_url_skip_encode?.includes('scopes')) {
                    const url = new URL(authorizationUri);
                    const queryParams = new URLSearchParams(url.search);
                    queryParams.delete('scope');
                    let newQuery = queryParams.toString();
                    if (scopes) {
                        newQuery = newQuery ? `${newQuery}&scope=${scopes}` : `scope=${scopes}`;
                    }
                    url.search = newQuery;
                    authorizationUri = url.toString();
                }

                if (provider.authorization_url_fragment) {
                    const urlObj = new URL(authorizationUri);
                    const { search } = urlObj;
                    urlObj.search = '';

                    authorizationUri = `${urlObj.toString()}#${provider.authorization_url_fragment}${search}`;
                }

                if (provider.authorization_url_replacements) {
                    const urlReplacements = provider.authorization_url_replacements || {};

                    Object.keys(provider.authorization_url_replacements).forEach((key) => {
                        const replacement = urlReplacements[key];
                        if (typeof replacement === 'string') {
                            authorizationUri = authorizationUri.replace(key, replacement);
                        }
                    });
                }

                if (provider.authorization_url_skip_empty) {
                    const url = new URL(authorizationUri);
                    const queryParams = new URLSearchParams(url.search);
                    // Remove any keys with undefined or empty string values
                    for (const [key, value] of queryParams.entries()) {
                        if (value === '') {
                            queryParams.delete(key);
                        }
                    }

                    url.search = queryParams.toString();
                    authorizationUri = url.toString();
                }

                void logCtx.info('Redirecting', {
                    authorizationUri,
                    providerConfigKey,
                    connectionId,
                    allAuthParams,
                    connectionConfig,
                    grantType: provider.token_params?.grant_type as string,
                    scopes: providerConfig.oauth_scopes ? providerConfig.oauth_scopes.split(',').join(provider.scope_separator || ' ') : ''
                });

                res.cookie(`oauth2-${session.id}`, '1', {
                    maxAge: 60 * 60 * 1000,
                    secure: req.secure,
                    httpOnly: true,
                    sameSite: req.secure ? 'none' : 'lax'
                });

                res.redirect(authorizationUri);
            } else {
                const grantType = provider.token_params.grant_type;
                const error = WSErrBuilder.UnknownGrantType(grantType);

                void logCtx.error('Redirecting', {
                    grantType,
                    basicAuthEnabled: provider.token_request_auth_method === 'basic',
                    connectionConfig
                });
                await logCtx.failed();

                await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
                return;
            }
        } catch (err) {
            const prettyError = stringifyError(err, { pretty: true });

            const error = WSErrBuilder.UnknownError();

            void logCtx.error(WSErrBuilder.UnknownError().message, { error, connectionConfig });
            await logCtx.failed();

            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError(prettyError));
        }
    }

    private async appRequest(
        provider: Provider,
        providerConfig: ProviderConfig,
        session: OAuthSession,
        req: Request,
        res: Response,
        authorizationParams: Record<string, string | undefined>,
        logCtx: LogContext
    ) {
        const channel = session.webSocketClientId;
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;

        const connectionConfig = {
            ...authorizationParams,
            appPublicLink: providerConfig.app_link
        };

        session.connectionConfig = connectionConfig as Record<string, string>;

        try {
            if (missesInterpolationParam(provider.authorization_url!, connectionConfig)) {
                const error = WSErrBuilder.InvalidConnectionConfig(provider.authorization_url!, JSON.stringify(connectionConfig));

                void logCtx.error(error.message, { ...connectionConfig });
                await logCtx.failed();

                await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
                return;
            }

            await oAuthSessionService.create(session);

            const appUrl = interpolateStringFromObject(provider.authorization_url!, {
                connectionConfig
            });

            const params = new URLSearchParams({
                state: session.id
            });

            const authorizationUri = `${appUrl}?${params.toString()}`;

            void logCtx.info('Redirecting', { authorizationUri, providerConfigKey, connectionId, connectionConfig });

            res.cookie(`oauth2-${session.id}`, '1', {
                maxAge: 60 * 60 * 1000,
                secure: req.secure,
                httpOnly: true,
                sameSite: req.secure ? 'none' : 'lax'
            });

            res.redirect(authorizationUri);
        } catch (err) {
            const prettyError = stringifyError(err, { pretty: true });

            void logCtx.error('Unknown error', { connectionConfig });
            await logCtx.failed();

            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError(prettyError));
        }
    }

    private async installPluginRequest(config: Config, session: OAuthSession, res: Response, logCtx: LogContext) {
        const channel = session.webSocketClientId;
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;

        try {
            await oAuthSessionService.create(session);

            const params = new URLSearchParams({
                payload: session.id
            });

            const authorizationUri = `${config.app_link}?${params.toString()}`;

            void logCtx.info('Redirecting to install URL', { authorizationUri, providerConfigKey, connectionId });

            res.redirect(authorizationUri);
        } catch (err) {
            const prettyError = stringifyError(err, { pretty: true });

            void logCtx.error('Unknown error');
            await logCtx.failed();

            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError(prettyError));
        }
    }

    private async mcpOauth2Request({
        provider,
        config,
        session,
        req,
        res,
        connectionConfig,
        callbackUrl,
        logCtx
    }: {
        provider: ProviderMcpOAUTH2;
        config: ProviderConfig;
        session: OAuthSession;
        req: Request;
        res: Response;
        connectionConfig: Record<string, string>;
        callbackUrl: string;
        logCtx: LogContext;
    }) {
        const channel = session.webSocketClientId;
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;
        const tokenUrl = typeof provider.token_url === 'string' ? provider.token_url : (provider.token_url?.['OAUTH2'] as string);

        try {
            const passedInterpolationCheck = await this.passesInterpolationParamsCheck({
                provider,
                connectionConfig,
                tokenUrl,
                logCtx,
                channel,
                providerConfigKey,
                connectionId,
                res
            });
            if (!passedInterpolationCheck) {
                return;
            }

            const codeChallenge = crypto
                .createHash('sha256')
                .update(session.codeVerifier!)
                .digest('base64')
                .replace(/\+/g, '-')
                .replace(/\//g, '_')
                .replace(/=+$/, '');

            await oAuthSessionService.create(session);

            const simpleOAuthClient = new simpleOauth2.AuthorizationCode(oauth2Client.getSimpleOAuth2ClientConfig(config, provider, connectionConfig));

            const reservedOAuthKeys = new Set(['response_type', 'code_challenge', 'code_challenge_method', 'state', 'redirect_uri', 'scope', 'client_id']);
            const providerAuthParams = Object.fromEntries(
                Object.entries(interpolateObjectValues(provider.authorization_params || {}, connectionConfig)).filter(([key]) => !reservedOAuthKeys.has(key))
            );
            const authParams = {
                ...providerAuthParams,
                response_type: 'code',
                code_challenge: codeChallenge,
                code_challenge_method: 'S256'
            };

            const scopeSeparator = provider.scope_separator || ' ';
            const scopes = config.oauth_scopes ? config.oauth_scopes.split(',').join(scopeSeparator) : '';
            const encodedScopes = config.oauth_scopes
                ? config.oauth_scopes
                      .split(',')
                      .map((s) => encodeURIComponent(s.trim()))
                      .join(scopeSeparator)
                : '';

            let authorizationUri = simpleOAuthClient.authorizeURL({
                client_id: config.oauth_client_id,
                redirect_uri: callbackUrl,
                scope: scopes,
                state: session.id,
                ...authParams
            });

            if (provider?.authorization_url_skip_encode?.includes('scopes')) {
                const url = new URL(authorizationUri);
                const queryParams = new URLSearchParams(url.search);
                queryParams.delete('scope');
                let newQuery = queryParams.toString();
                if (encodedScopes) {
                    newQuery = newQuery ? `${newQuery}&scope=${encodedScopes}` : `scope=${encodedScopes}`;
                }
                url.search = newQuery;
                authorizationUri = url.toString();
            }

            void logCtx.info('Redirecting', {
                authorizationUri,
                providerConfigKey,
                connectionId,
                allAuthParams: authParams,
                connectionConfig,
                grantType: provider.token_params?.['grant_type'] as string,
                scopes
            });

            res.cookie(`oauth2-${session.id}`, '1', {
                maxAge: 60 * 60 * 1000,
                secure: req.secure,
                httpOnly: true,
                sameSite: req.secure ? 'none' : 'lax'
            });

            res.redirect(authorizationUri);
        } catch (err) {
            const prettyError = stringifyError(err, { pretty: true });

            void logCtx.error('Unknown error', { connectionConfig });
            await logCtx.failed();

            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError(prettyError));
        }
    }

    private async mcpGenericRequest({
        provider,
        config,
        session,
        req,
        res,
        connectionConfig,
        callbackUrl,
        environment,
        logCtx
    }: {
        provider: ProviderMcpOAuth2Generic;
        config: ProviderConfig;
        session: OAuthSession;
        req: Request;
        res: Response;
        connectionConfig: Record<string, string>;
        callbackUrl: string;
        environment: DBEnvironment;
        logCtx: LogContext;
    }) {
        const channel = session.webSocketClientId;
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;

        try {
            const mcpServerUrl = provider.mcp_server_url || connectionConfig['mcp_server_url'];
            if (!mcpServerUrl) {
                const error = WSErrBuilder.InvalidConnectionConfig('mcp_server_url', JSON.stringify(connectionConfig));
                void logCtx.error(error.message);
                await logCtx.failed();
                await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
                return;
            }

            const discoveryResult = await genericMcpClient.discoverMcpMetadata(mcpServerUrl, logCtx);
            if (!discoveryResult.success || !discoveryResult.metadata) {
                const error = WSErrBuilder.UnknownError(discoveryResult.error || 'Failed to discover MCP metadata');
                void logCtx.error(error.message);
                await logCtx.failed();
                await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
                return;
            }

            const { metadata, resourceMetadata, scopes: discoveredScopes } = discoveryResult;

            const scopeSeparator = provider.scope_separator || ' ';
            const scopes =
                config.oauth_scopes === null || config.oauth_scopes === undefined
                    ? discoveredScopes?.join(scopeSeparator)
                    : config.oauth_scopes
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .join(scopeSeparator);

            const tokenEndpointAuthMethod = genericMcpClient.chooseMcpTokenEndpointAuthMethod(metadata);
            const clientMetadata: OAuthClientMetadata = {
                redirect_uris: [callbackUrl],
                token_endpoint_auth_method: tokenEndpointAuthMethod,
                grant_types: ['authorization_code', 'refresh_token'],
                response_types: ['code'],
                client_name: config.custom?.['oauth_client_name'] || 'Nango Dynamic MCP Client',
                client_uri: config.custom?.['oauth_client_uri'] || 'https://nango.dev',
                ...(config.custom?.['oauth_client_logo_uri'] && { logo_uri: config.custom['oauth_client_logo_uri'] }),
                scope: scopes || ''
            };

            let clientInformation: OAuthClientInformation;
            const cimdUrl = getGlobalClientMetadataDocumentUrl(environment.uuid, config.unique_key);
            const clientIdMethod = genericMcpClient.chooseMcpClientIdMethod(metadata, cimdUrl);
            metrics.increment(metrics.Types.MCP_CLIENT_ID_METHOD, 1, {
                method: clientIdMethod,
                provider: config.provider,
                providerConfigKey: config.unique_key,
                environmentId: environment.id
            });
            if (clientIdMethod === 'cimd' && cimdUrl) {
                clientInformation = { client_id: cimdUrl };
            } else if (clientIdMethod === 'dcr') {
                clientInformation = await registerClient(mcpServerUrl, {
                    metadata,
                    clientMetadata,
                    fetchFn: genericMcpClient.mcpOAuthFetch
                });
            } else {
                clientInformation = {
                    client_id: 'nango-client',
                    ...clientMetadata
                };
            }

            const resource = resourceMetadata?.resource ? new URL(resourceMetadata.resource) : undefined;

            const authResult = await startAuthorization(mcpServerUrl, {
                metadata,
                clientInformation,
                redirectUrl: callbackUrl,
                state: session.id,
                scope: scopes || '',
                ...(resource && { resource })
            });

            // The client secret is kept out of oauth_client_info: it waits encrypted in the session, then the callback
            // moves it to the encrypted credentials. A value passed in by the caller is dropped.
            const { client_secret: clientSecret, ...publicClientInformation } = clientInformation;
            const { mcp_oauth_client_secret: _callerClientSecret, ...sessionConnectionConfig } = session.connectionConfig;
            session.connectionConfig = {
                ...sessionConnectionConfig,
                oauth_metadata: JSON.stringify(metadata),
                oauth_client_info: JSON.stringify(publicClientInformation),
                oauth_resource_url: resource?.href || '',
                oauth_code_verifier: authResult.codeVerifier,
                mcp_server_url: mcpServerUrl,
                ...(clientSecret && { mcp_oauth_client_secret: genericMcpClient.encryptMcpClientSecret(clientSecret) })
            };

            await oAuthSessionService.create(session);

            void logCtx.info('Redirecting to authorization URL', {
                authorizationUrl: authResult.authorizationUrl.href,
                providerConfigKey,
                connectionId,
                scopes: scopes || ''
            });

            res.cookie(`oauth2-${session.id}`, '1', {
                maxAge: 60 * 60 * 1000,
                secure: req.secure,
                httpOnly: true,
                sameSite: req.secure ? 'none' : 'lax'
            });
            res.redirect(authResult.authorizationUrl.href);
        } catch (err) {
            const prettyError = stringifyError(err, { pretty: true });

            void logCtx.error('Unknown error', { error: prettyError, connectionConfig });
            await logCtx.failed();

            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError(prettyError));
        }
    }

    // In OAuth 2 we are guaranteed that the state parameter will be sent back to us
    // for the entire journey. With OAuth 1.0a we have to register the callback URL
    // in a first step and will get called back there. We need to manually include the state
    // param there, otherwise we won't be able to identify the user in the callback
    private async oauth1Request(provider: Provider, config: ProviderConfig, session: OAuthSession, res: Response, callbackUrl: string, logCtx: LogContext) {
        const callbackParams = new URLSearchParams({
            state: session.id
        });
        const channel = session.webSocketClientId;
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;

        const oAuth1CallbackURL = `${callbackUrl}?${callbackParams.toString()}`;

        void logCtx.info('OAuth callback URL was retrieved', { url: oAuth1CallbackURL });

        const oAuth1Client = new OAuth1Client(config, provider, oAuth1CallbackURL);

        let tokenResult: OAuth1RequestTokenResult | undefined;
        try {
            tokenResult = await oAuth1Client.getOAuthRequestToken();
        } catch (err) {
            const error = errorToObject(err);
            errorManager.report(new Error('token_retrieval_error'), {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.AUTH,
                environmentId: session.environmentId,
                metadata: error
            });

            const userError = WSErrBuilder.TokenError();
            void logCtx.error(userError.message, { error: err, url: oAuth1CallbackURL });
            await logCtx.failed();

            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, userError);
        }

        session.requestTokenSecret = tokenResult.request_token_secret;
        await oAuthSessionService.create(session);
        const redirectUrl = oAuth1Client.getAuthorizationURL(tokenResult, oAuth1CallbackURL);

        void logCtx.info('Successfully requested token. Redirecting...', {
            providerConfigKey,
            connectionId,
            redirectUrl
        });

        // All worked, let's redirect the user to the authorization page
        res.redirect(redirectUrl);
    }

    public async oauthCallback(req: Request, res: Response<any, any>, _: NextFunction) {
        const state = req.query['state'] || req.query['payload'] || req.query['customField']; // 'payload' for crisp plugin install, 'customField' for shopline-oauth

        const installation_id = req.query['installation_id'] as string | undefined;
        const action = req.query['setup_action'] as string;

        if (!state && installation_id && action) {
            res.redirect(basePublicUrl);
            return;
        }
        if (state == null) {
            const err = new Error('No state found in callback');
            errorManager.report(err, { source: ErrorSourceEnum.PLATFORM, operation: LogActionEnum.AUTH });
            authHtml({ res, error: err.message });
            return;
        }

        let session;
        try {
            session = await oAuthSessionService.findById(state as string);
        } catch (err) {
            errorManager.report(err, { source: ErrorSourceEnum.PLATFORM, operation: LogActionEnum.AUTH });
            authHtml({ res, error: 'invalid_oauth_state' });
            return;
        }

        if (session == null) {
            const err = new Error(`No session found for state: ${JSON.stringify(state)}`);

            errorManager.report(err, { source: ErrorSourceEnum.PLATFORM, operation: LogActionEnum.AUTH });
            authHtml({ res, error: err.message });
            return;
        } else {
            await oAuthSessionService.delete(state as string);
        }

        let logCtx: LogContext | undefined;
        let connectionCreationContext: { environment: DBEnvironment; account: DBTeam; config: ProviderConfig } | undefined;

        const channel = session.webSocketClientId;
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;

        try {
            const accountRes = await accountService.getAccountContext({ environmentId: session.environmentId });
            if (!accountRes) {
                const error = WSErrBuilder.EnvironmentOrAccountNotFound();
                await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
                return;
            }

            const { environment, account } = accountRes;
            (res.locals as Partial<RequestLocals>).oauthAttempt = {
                account,
                environment,
                providerConfigKey,
                authMode: session.authMode,
                isConnectSession: Boolean(session.connectSessionId)
            } satisfies RequestLocals['oauthAttempt'];

            logCtx = logContextGetter.get({ id: session.activityLogId, accountId: account.id });

            void logCtx.debug('Received callback', { providerConfigKey, connectionId });

            const provider = getProvider(session.provider);
            if (!provider) {
                const error = WSErrBuilder.UnknownProviderTemplate(session.provider);
                void logCtx.error(error.message);
                await logCtx.failed();
                await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
                return;
            }

            const config = (await configService.getProviderConfig(session.providerConfigKey, session.environmentId))!;
            connectionCreationContext = { environment, account, config };
            await logCtx.enrichOperation({ integrationId: config.id!, integrationName: config.unique_key, providerName: config.provider });

            const usesStateCookie =
                session.authMode === 'OAUTH2' ||
                session.authMode === 'CUSTOM' ||
                session.authMode === 'MCP_OAUTH2' ||
                session.authMode === 'MCP_OAUTH2_GENERIC';
            if (usesStateCookie) {
                const cookiePresent = req.cookies[`oauth2-${session.id}`] === '1';
                if (cookiePresent) {
                    metrics.increment(metrics.Types.AUTH_CALLBACK_STATE_COOKIE, 1, {
                        account_id: account.id,
                        present: 'true'
                    });
                } else {
                    // Flag off (default) => keep current behaviour (measure only); on => reject below.
                    // Connect session browser binding implies it: without it, a bound browser could start the flow and
                    // hand the provider approval URL to someone else.
                    const enforced =
                        (await getFlags().isOAuthStateCookieEnforced(account.uuid)) ||
                        (Boolean(session.connectSessionId) && (await getFlags().isConnectSessionBrowserBindingEnabled(account.uuid)));
                    // How the callback reached us: `navigate`/`document` = a real top-level browser redirect (so a
                    // missing cookie points to an iframe/3p-cookie/expiry issue), `cors`/`empty` = a fetch/XHR
                    // forward, and absent = a non-browser server-side call. The rest corroborate that classification.
                    const userAgent = req.get('user-agent') ?? '';
                    metrics.increment(metrics.Types.AUTH_CALLBACK_STATE_COOKIE, 1, {
                        account_id: account.id,
                        present: 'false',
                        enforced: String(enforced),
                        auth_mode: session.authMode,
                        provider: config.provider,
                        sec_fetch_mode: normalizeHeaderTag(req.get('sec-fetch-mode'), SEC_FETCH_MODE_VALUES),
                        sec_fetch_dest: normalizeHeaderTag(req.get('sec-fetch-dest'), SEC_FETCH_DEST_VALUES),
                        sec_fetch_site: normalizeHeaderTag(req.get('sec-fetch-site'), SEC_FETCH_SITE_VALUES),
                        is_browser_ua: String(/mozilla|applewebkit|gecko|chrome|safari|firefox|edg/i.test(userAgent)),
                        has_referer: String(Boolean(req.get('referer'))),
                        has_any_cookie: String(Boolean(req.get('cookie'))),
                        req_secure: String(req.secure)
                    });

                    if (enforced) {
                        const error = WSErrBuilder.MissingStateCookie();
                        void logCtx.error('Rejecting OAuth callback: state cookie missing', { providerConfigKey, connectionId });
                        await logCtx.failed();
                        await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
                        return;
                    }
                }
            }

            if (session.authMode === 'OAUTH2' || session.authMode === 'CUSTOM' || session.authMode === 'MCP_OAUTH2') {
                await this.oauth2Callback(provider as ProviderOAuth2, config, session, req, res, environment, account, logCtx);
                return;
            } else if (session.authMode === 'MCP_OAUTH2_GENERIC') {
                await this.mcpGenericCallback(provider as ProviderMcpOAuth2Generic, config, session, req, res, environment, account, logCtx);
                return;
            } else if (session.authMode === 'OAUTH1') {
                await this.oauth1Callback(provider, config, session, req, res, environment, account, logCtx);
                return;
            } else if (session.authMode === 'INSTALL_PLUGIN') {
                await this.installPluginCallback(provider as ProviderInstallPlugin, config, session, req, res, environment, account, logCtx);
                return;
            }

            const error = WSErrBuilder.UnknownAuthMode(session.authMode);
            void logCtx.error(error.message, { url: req.originalUrl });
            await logCtx.failed();

            await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
            return;
        } catch (err) {
            if (err instanceof ConnectionCreationCappedError) {
                void logCtx?.error(err.message);
                await logCtx?.failed();
                if (connectionCreationContext) {
                    void connectionCreationFailedHook(
                        {
                            connection: {
                                connection_id: connectionId,
                                provider_config_key: providerConfigKey,
                                webhook_url_override: session.webhookUrlOverride
                            },
                            environment: connectionCreationContext.environment,
                            account: connectionCreationContext.account,
                            auth_mode: session.authMode,
                            error: {
                                type: 'resource_capped',
                                description: err.message
                            },
                            operation: 'unknown'
                        },
                        connectionCreationContext.account,
                        connectionCreationContext.config
                    );
                }
                return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.ResourceCapped(err.message));
            }

            const prettyError = stringifyError(err, { pretty: true });

            errorManager.report(err, { source: ErrorSourceEnum.PLATFORM, operation: LogActionEnum.AUTH, environmentId: session.environmentId });

            void logCtx?.error('Unknown error', { error: err, url: req.originalUrl });
            await logCtx?.failed();

            metrics.increment(metrics.Types.AUTH_FAILURE, 1, {
                auth_mode: 'OAUTH2',
                provider: session.provider,
                providerConfigKey,
                environmentId: session.environmentId
            });

            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError(prettyError));
        }
    }

    /**
     * Finish a GitHub App connection without token exchange.
     * Used when the installation already exists or when GitHub sends an update without auth code.
     */
    private async finishGithubAppConnectionWithoutTokenExchange({
        session,
        config,
        provider,
        installationId,
        connectionId,
        providerConfigKey,
        channel,
        environment,
        account,
        logCtx,
        res
    }: {
        session: OAuthSession;
        config: ProviderConfig;
        provider: ProviderOAuth2 | ProviderCustom;
        installationId: string | undefined;
        connectionId: string;
        providerConfigKey: string;
        channel: string | undefined;
        environment: DBEnvironment;
        account: DBTeam;
        logCtx: LogContext;
        res: Response;
    }): Promise<void> {
        const connectionConfig = {
            ...session.connectionConfig,
            app_id: config?.custom?.['app_id'],
            installation_id: installationId
        };

        let connectSession: ConnectSessionAndEndUser | undefined;

        if (session.connectSessionId) {
            const connectSessionRes = await getConnectSession(db.knex, {
                id: session.connectSessionId,
                accountId: account.id,
                environmentId: environment.id
            });
            if (connectSessionRes.isErr()) {
                void logCtx.error('Failed to get session', { error: connectSessionRes.error });
                await logCtx.failed();
                await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to get session'));
                return;
            }
            connectSession = connectSessionRes.value;
        }

        const tags = connectSession?.connectSession.tags;

        const queueCreatedWebhook = await prepareConnectionCreatedWebhook({
            account,
            environment,
            providerConfig: config,
            auth_mode: 'APP',
            endUser: connectSession?.connectSession.endUser ?? undefined
        });
        const connCreatedHook = (upsertResult: ConnectionUpsertResponse) => {
            noteConnectionUpsert(res.req, {
                operation: upsertResult.operation,
                connectionId: upsertResult.connection.connection_id,
                providerConfigKey: upsertResult.connection.provider_config_key,
                account: { id: account.id, uuid: account.uuid },
                environment: { uuid: environment.uuid, name: environment.name },
                endUser: connectSession?.connectSession.endUser ?? undefined,
                authType: oauthAuthType(session)
            });

            void connectionCreatedHook(
                {
                    connection: upsertResult.connection,
                    environment,
                    account,
                    auth_mode: 'APP',
                    operation: upsertResult.operation,
                    endUser: connectSession?.connectSession.endUser ?? undefined
                },
                account,
                config,
                logContextGetter,
                { initiateSync: true, runPostConnectionScript: false, webhookQueued: Boolean(queueCreatedWebhook) }
            );
        };

        const credentials = await connectionService.createAppCredentials({
            integration: config,
            provider: provider as unknown as ProviderGithubApp,
            connectionConfig
        });
        if (credentials.isErr()) {
            void logCtx.error('Failed to finish connection', { error: credentials.error });
            await logCtx.failed();
            await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to finish connection'));
            return;
        }

        const upsertParams: Parameters<typeof connectionService.upsertConnection>[1] = {
            connectionId,
            providerConfigKey: config.unique_key,
            parsedRawCredentials: credentials.value,
            connectionConfig,
            webhookUrlOverride: session.webhookUrlOverride,
            environmentId: config.environment_id,
            tags
        };
        const [upsertedConnection] = await db.knex.transaction(async (trx) => {
            const upserted = await connectionService.upsertConnection(trx, upsertParams);
            await queueCreatedWebhook?.(trx, upserted);
            return upserted;
        });
        if (upsertedConnection) {
            connCreatedHook(upsertedConnection);
        }
        void logCtx.info('App connection was approved and credentials were saved');

        if (session.connectSessionId && upsertedConnection?.connection && connectSession) {
            await syncEndUserToConnection(db.knex, {
                connectSession: connectSession.connectSession,
                connection: upsertedConnection.connection,
                account,
                environment
            });
        }

        await logCtx.success();

        await publisher.notifySuccess({
            res,
            wsClientId: channel,
            providerConfigKey,
            connectionId: upsertedConnection?.connection.connection_id ?? connectionId,
            isPending: false
        });
    }

    private async oauth2Callback(
        provider: ProviderOAuth2 | ProviderCustom,
        config: ProviderConfig,
        session: OAuthSession,
        req: Request,
        res: Response,
        environment: DBEnvironment,
        account: DBTeam,
        logCtx: LogContext
    ) {
        const authCodeParam = provider.authorization_code_param_in_callback || 'code';
        const authorizationCode = req.query[authCodeParam] as string | undefined;

        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;
        const channel = session.webSocketClientId;
        const callbackMetadata = getConnectionMetadataFromCallbackRequest(req.query, provider);

        const installationId = req.query['installation_id'] as string | undefined;
        const authMode = session.authMode;
        const setupAction = req.query['setup_action'] as string | undefined;

        // When there's an installationId in CUSTOM mode, check if this installation already exists
        // This handles the case where GitHub sends setup_action=install even when just adding repos
        if (authMode === 'CUSTOM' && installationId) {
            const existingConnections = await connectionService.findConnectionsByMultipleConnectionConfigValues(
                { installation_id: installationId },
                session.environmentId
            );

            // Only skip token exchange if we find an existing connection for the same provider config
            const existingConnection = existingConnections?.find((c) => c.provider_config_key === providerConfigKey);
            if (existingConnection) {
                // Connection with this installation_id already exists for this integration
                // Skip token exchange and use app credentials to update the existing connection
                // We use existingConnection.connection_id to avoid creating duplicates
                void logCtx.info('Existing installation found, skipping token exchange', {
                    installationId,
                    existingConnectionId: existingConnection.connection_id
                });

                await this.finishGithubAppConnectionWithoutTokenExchange({
                    session,
                    config,
                    provider,
                    installationId,
                    connectionId: existingConnection.connection_id,
                    providerConfigKey,
                    channel,
                    environment,
                    account,
                    logCtx,
                    res
                });
                return;
            }
        }

        if (!authorizationCode && authMode === 'CUSTOM' && setupAction === 'update') {
            // this means the app was already installed and another user is trying to update the app
            // in this case we don't need the auth token
            await this.finishGithubAppConnectionWithoutTokenExchange({
                session,
                config,
                provider,
                installationId,
                connectionId,
                providerConfigKey,
                channel,
                environment,
                account,
                logCtx,
                res
            });
            return;
        }

        if (!authorizationCode) {
            const providerContext = WSErrBuilder.getProviderErrorContextFromQuery(req.query as Record<string, unknown>);
            const error = WSErrBuilder.InvalidCallbackOAuth2(providerContext);
            void logCtx.error(error.message, {
                config: {
                    scopes: config.oauth_scopes,
                    basicAuthEnabled: provider.token_request_auth_method === 'basic',
                    tokenParams: provider.token_params as string
                },
                response: {
                    ...(req.query && { queryParams: req.query })
                }
            });
            await logCtx.failed();

            void connectionCreationFailedHook(
                {
                    connection: { connection_id: connectionId, provider_config_key: providerConfigKey, webhook_url_override: session.webhookUrlOverride },
                    environment,
                    account,
                    auth_mode: provider.auth_mode,
                    error: {
                        type: 'invalid_callback',
                        description: error.message
                    },
                    operation: 'unknown'
                },
                account,
                config
            );

            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
        }

        if (session.authMode === 'CUSTOM' && req.query['setup_action'] === 'update' && installationId) {
            // this means the update request was performed from the provider itself
            if (!req.query['state']) {
                res.redirect(basePublicUrl);

                return;
            }

            // this could be a new connection that is actually using updated permissions
            // so we continue to upsert the connection to be sure
        }

        // check for oauth overrides in the connection config
        if (session.connectionConfig['oauth_client_id_override']) {
            config.oauth_client_id = session.connectionConfig['oauth_client_id_override'];
        }

        if (session.connectionConfig['oauth_client_secret_override']) {
            config.oauth_client_secret = session.connectionConfig['oauth_client_secret_override'];
        }

        if (session.connectionConfig['oauth_scopes']) {
            config.oauth_scopes = session.connectionConfig['oauth_scopes'];
        }

        return this.handleTokenExchangeAndConnectionCreation(
            provider,
            config,
            session,
            authorizationCode,
            installationId,
            res,
            environment,
            account,
            logCtx,
            callbackMetadata,
            undefined
        );
    }

    public async oauth2WebhookInstallation(
        provider: ProviderOAuth2,
        config: ProviderConfig,
        session: OAuthSession,
        webhookPayload: Record<string, any>,
        environment: DBEnvironment,
        account: DBTeam,
        logCtx: LogContext
    ) {
        const authCodeParam = provider.authorization_code_param_in_webhook || 'code';

        const authorizationCode = extractValueByPath(webhookPayload, authCodeParam);
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;
        const webhookMetadata = getConnectionMetadata(webhookPayload, provider, 'webhook_response_metadata');

        if (!authorizationCode) {
            const error = WSErrBuilder.InvalidCallbackOAuth2();
            void logCtx.error(error.message, {
                scopes: config.oauth_scopes,
                basicAuthEnabled: provider.token_request_auth_method === 'basic',
                tokenParams: provider.token_params as string
            });
            await logCtx.failed();

            void connectionCreationFailedHook(
                {
                    connection: { connection_id: connectionId, provider_config_key: providerConfigKey, webhook_url_override: session.webhookUrlOverride },
                    environment,
                    account,
                    auth_mode: provider.auth_mode,
                    error: {
                        type: 'invalid_webhook',
                        description: error.message
                    },
                    operation: 'unknown'
                },
                account,
                config
            );
        }
        return this.handleTokenExchangeAndConnectionCreation(
            provider,
            config,
            session,
            authorizationCode,
            undefined,
            null,
            environment,
            account,
            logCtx,
            undefined,
            webhookMetadata
        );
    }

    private async handleTokenExchangeAndConnectionCreation(
        provider: ProviderOAuth2 | ProviderCustom,
        config: ProviderConfig,
        session: OAuthSession,
        authorizationCode: string,
        installationId: string | undefined,
        res: Response | null,
        environment: DBEnvironment,
        account: DBTeam,
        logCtx: LogContext,
        callbackMetadata?: Record<string, string>,
        webhookMetadata?: Record<string, string>
    ) {
        // Entered twice: from the OAuth callback, which has a response and so a route middleware to record
        // the event, and from a provider webhook (a Sentry install), which has neither.
        const auditRequest = res?.req;
        const markUpsert = (upserted: ConnectionUpsertResponse, endUser: InternalEndUser | undefined) => {
            const upsert = {
                operation: upserted.operation as unknown as AuthOperationType,
                connectionId: upserted.connection.connection_id,
                providerConfigKey: upserted.connection.provider_config_key,
                account: { id: account.id, uuid: account.uuid },
                environment: { uuid: environment.uuid, name: environment.name },
                endUser
            };
            if (auditRequest) {
                noteConnectionUpsert(auditRequest, { ...upsert, authType: oauthAuthType(session) });
                return;
            }
            void recordConnectionCreated({ ...upsert, auditAttribution: { kind: 'no-attribution', reason: 'provider webhook' } });
        };
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;
        const channel = session.webSocketClientId;

        let connectionConfig: Record<string, any> = {
            ...callbackMetadata,
            ...webhookMetadata,
            ...session.connectionConfig
        };

        // Callback query params are attacker-controlled; a URL among them must point at the provider.
        const disallowedCallbackMetadata = findDisallowedProviderMetadata(provider, config, { ...callbackMetadata, ...webhookMetadata }, { connectionId });
        if (disallowedCallbackMetadata.length > 0) {
            const error = WSErrBuilder.ProviderHostNotAllowed(disallowedCallbackMetadata);
            void logCtx.error(error.message);
            await logCtx.failed();

            if (res) {
                await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
            }
            return;
        }

        const simpleOAuthClient = new simpleOauth2.AuthorizationCode(oauth2Client.getSimpleOAuth2ClientConfig(config, provider, connectionConfig));
        let additionalTokenParams: Record<string, string | undefined> = {};
        if (provider.token_params !== undefined) {
            // We need to remove grant_type, simpleOAuth2 handles that for us
            const deepCopy = JSON.parse(JSON.stringify(provider.token_params));
            additionalTokenParams = interpolateObjectValues(deepCopy, connectionConfig);
        }

        // We always implement PKCE, no matter whether the server requires it or not,
        // unless it has been explicitly disabled for this provider template
        if (!provider.disable_pkce) {
            additionalTokenParams['code_verifier'] = session.codeVerifier!;
        }

        const headers: Record<string, string> = {};

        if (provider.token_request_auth_method === 'basic') {
            headers['Authorization'] = 'Basic ' + Buffer.from(config.oauth_client_id + ':' + config.oauth_client_secret).toString('base64');
        }

        try {
            let rawCredentials: object;

            void logCtx.info('Initiating token request', {
                provider: session.provider,
                providerConfigKey,
                connectionId,
                additionalTokenParams,
                authorizationCode,
                scopes: config.oauth_scopes,
                basicAuthEnabled: provider.token_request_auth_method === 'basic',
                tokenParams: provider.token_params
            });

            const tokenUrl = typeof provider.token_url === 'string' ? provider.token_url : (provider.token_url?.['OAUTH2'] as string);
            const interpolatedTokenUrl = makeUrl(tokenUrl, connectionConfig, provider.token_url_skip_encode);
            assertOAuthUrlAllowed(provider, config, interpolatedTokenUrl, { connectionId });
            await assertSafeOAuthUrl(interpolatedTokenUrl.href);
            if (providerClientManager.shouldUseProviderClient(session.provider)) {
                rawCredentials = await providerClientManager.getToken(
                    config,
                    provider as ProviderOAuth2,
                    interpolatedTokenUrl.href,
                    authorizationCode,
                    session.callbackUrl,
                    session.codeVerifier!,
                    connectionConfig,
                    session.id
                );
            } else {
                const accessToken = await simpleOAuthClient.getToken(
                    {
                        code: authorizationCode,
                        redirect_uri: session.callbackUrl,
                        ...additionalTokenParams
                    },
                    {
                        headers
                    }
                );
                rawCredentials = accessToken.token;
            }

            void logCtx.info('Token response received', { provider: session.provider, providerConfigKey, connectionId });

            const tokenMetadata = getConnectionMetadata(rawCredentials, provider, 'token_response_metadata');
            const disallowedTokenMetadata = findDisallowedProviderMetadata(provider, config, tokenMetadata, { connectionId });
            if (disallowedTokenMetadata.length > 0) {
                const error = WSErrBuilder.ProviderHostNotAllowed(disallowedTokenMetadata);
                void logCtx.error(error.message);
                await logCtx.failed();

                if (res) {
                    await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
                }
                return;
            }

            let parsedRawCredentials: OAuth2Credentials;

            try {
                parsedRawCredentials = connectionService.parseRawCredentials(rawCredentials, 'OAUTH2', provider as ProviderOAuth2) as OAuth2Credentials;
            } catch (err) {
                void logCtx.error('The OAuth token response from the server could not be parsed - OAuth flow failed.', { error: err, rawCredentials });
                await logCtx.failed();

                void connectionCreationFailedHook(
                    {
                        connection: { connection_id: connectionId, provider_config_key: providerConfigKey, webhook_url_override: session.webhookUrlOverride },
                        environment,
                        account,
                        auth_mode: provider.auth_mode,
                        error: {
                            type: 'unable_to_parse_token_response',
                            description: 'OAuth2 token request failed, response from the server could not be parsed'
                        },
                        operation: 'unknown'
                    },
                    account,
                    config
                );

                if (res) {
                    await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError());
                }
                return;
            }

            connectionConfig = {
                ...tokenMetadata,
                ...callbackMetadata,
                ...webhookMetadata,
                ...Object.keys(session.connectionConfig).reduce<Record<string, any>>((acc, key) => {
                    if (session.connectionConfig[key] !== '') {
                        acc[key] = session.connectionConfig[key];
                    } else if (key in tokenMetadata || key in (callbackMetadata || {})) {
                        acc[key] = tokenMetadata[key] || (callbackMetadata || {})[key];
                    } else {
                        acc[key] = '';
                    }
                    return acc;
                }, {})
            };

            let pending = false;

            if (provider.auth_mode === 'CUSTOM' && !connectionConfig['installation_id'] && !installationId) {
                pending = true;

                const custom = config.custom as Record<string, string>;
                connectionConfig = {
                    ...connectionConfig,
                    app_id: custom['app_id'],
                    pending,
                    pendingLog: logCtx.id
                };
            }

            if (provider.auth_mode === 'CUSTOM' && installationId) {
                connectionConfig = {
                    ...connectionConfig,
                    installation_id: installationId
                };
            }

            if (connectionConfig['oauth_client_id_override']) {
                parsedRawCredentials = {
                    ...parsedRawCredentials,
                    config_override: {
                        client_id: connectionConfig['oauth_client_id_override']
                    }
                };

                const { oauth_client_id_override: _, ...rest } = connectionConfig;
                connectionConfig = rest;
            }

            if (connectionConfig['oauth_client_secret_override']) {
                parsedRawCredentials = {
                    ...parsedRawCredentials,
                    config_override: {
                        ...parsedRawCredentials.config_override,
                        client_secret: connectionConfig['oauth_client_secret_override']
                    }
                };

                const { oauth_client_secret_override: _, ...rest } = connectionConfig;
                connectionConfig = rest;
            }

            if (connectionConfig['oauth_scopes_override']) {
                connectionConfig['oauth_scopes_override'] = !Array.isArray(connectionConfig['oauth_scopes_override'])
                    ? connectionConfig['oauth_scopes_override'].split(',')
                    : connectionConfig['oauth_scopes_override'];
            }

            // override refresh_token during connection creation
            if (connectionConfig['oauth_refresh_token_override']) {
                parsedRawCredentials = {
                    ...parsedRawCredentials,
                    refresh_token: connectionConfig['oauth_refresh_token_override'],
                    raw: {
                        ...parsedRawCredentials.raw,
                        refresh_token: connectionConfig['oauth_refresh_token_override']
                    }
                };

                const { oauth_refresh_token_override: _, ...rest } = connectionConfig;
                connectionConfig = { ...rest, overrideTokenRefresh: true };
            }

            let connectSession: ConnectSessionAndEndUser | undefined;
            if (session.connectSessionId) {
                const connectSessionRes = await getConnectSession(db.knex, {
                    id: session.connectSessionId,
                    accountId: account.id,
                    environmentId: environment.id
                });
                if (connectSessionRes.isErr()) {
                    void logCtx.error('Failed to get session');
                    await logCtx.failed();
                    if (res) {
                        await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to get session'));
                    }
                    return;
                }
                connectSession = connectSessionRes.value;
            }

            const tags = connectSession?.connectSession.tags;

            const queueCreatedWebhook = await prepareConnectionCreatedWebhook({
                account,
                environment,
                providerConfig: config,
                auth_mode: provider.auth_mode,
                endUser: connectSession?.connectSession.endUser ?? undefined
            });
            const upsertParams: Parameters<typeof connectionService.upsertConnection>[1] = {
                connectionId,
                providerConfigKey,
                parsedRawCredentials,
                connectionConfig,
                webhookUrlOverride: session.webhookUrlOverride,
                environmentId: session.environmentId,
                tags
            };
            const [updatedConnection] = await db.knex.transaction(async (trx) => {
                const upserted = await connectionService.upsertConnection(trx, upsertParams);
                await queueCreatedWebhook?.(trx, upserted);
                return upserted;
            });

            if (!updatedConnection) {
                void logCtx.error('Failed to create connection');
                await logCtx.failed();
                if (res) {
                    await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to create connection'));
                }
                return;
            }

            const customValidationResponse = await validateConnection({
                connection: updatedConnection.connection,
                config,
                account,
                environment,
                logCtx
            });

            if (customValidationResponse.isErr()) {
                void logCtx.error('Connection failed custom validation', { error: customValidationResponse.error });

                const message = await handleValidateConnectionFailure({
                    operation: updatedConnection.operation,
                    connection: updatedConnection.connection,
                    config,
                    account,
                    environment,
                    provider,
                    error: customValidationResponse.error,
                    logCtx
                });

                await logCtx.failed();

                if (res) {
                    await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.FailedCredentialsCheck(message));
                }
                return;
            }

            if (connectSession) {
                await syncEndUserToConnection(db.knex, {
                    connectSession: connectSession.connectSession,
                    connection: updatedConnection.connection,
                    account,
                    environment
                });
            }

            void logCtx.debug(
                `OAuth connection successful${provider.auth_mode === 'CUSTOM' && !installationId ? ' and request for app approval is pending' : ''}`,
                {
                    additionalTokenParams,
                    authorizationCode,
                    scopes: config.oauth_scopes,
                    basicAuthEnabled: provider.token_request_auth_method === 'basic',
                    tokenParams: provider.token_params
                }
            );

            await logCtx.enrichOperation({ connectionId: updatedConnection.connection.id, connectionName: updatedConnection.connection.connection_id });
            // don't initiate a sync if custom because this is the first step of the oauth flow
            const initiateSync = provider.auth_mode === 'CUSTOM' ? false : true;
            const runPostConnectionScript = true;
            markUpsert(updatedConnection, connectSession?.connectSession.endUser ?? undefined);
            void connectionCreatedHook(
                {
                    connection: updatedConnection.connection,
                    environment,
                    account,
                    auth_mode: provider.auth_mode,
                    operation: updatedConnection.operation,
                    endUser: connectSession?.connectSession.endUser ?? undefined
                },
                account,
                config,
                logContextGetter,
                { initiateSync, runPostConnectionScript, webhookQueued: Boolean(queueCreatedWebhook) }
            );

            if (provider.auth_mode === 'CUSTOM' && installationId) {
                pending = false;
                const connCreatedHook = (upserted: ConnectionUpsertResponse) => {
                    markUpsert(upserted, connectSession?.connectSession.endUser ?? undefined);
                    void connectionCreatedHook(
                        {
                            connection: upserted.connection,
                            environment,
                            account,
                            auth_mode: provider.auth_mode,
                            operation: upserted.operation,
                            endUser: connectSession?.connectSession.endUser ?? undefined
                        },
                        account,
                        config,
                        logContextGetter,
                        { initiateSync: true, runPostConnectionScript: false }
                    );
                };
                const createRes = await connectionService.getAppCredentialsAndFinishConnection(
                    connectionId,
                    config,
                    provider as unknown as ProviderGithubApp,
                    connectionConfig,
                    logCtx,
                    connCreatedHook,
                    connectSession?.connectSession.tags || {},
                    session.webhookUrlOverride
                );
                if (createRes.isErr()) {
                    let responseData = null;
                    if (
                        createRes.error instanceof Error &&
                        'cause' in createRes.error &&
                        createRes.error.cause &&
                        typeof createRes.error.cause === 'object' &&
                        'response' in createRes.error.cause
                    ) {
                        responseData = (createRes.error.cause as any).response?.data;
                    }

                    void logCtx.error('Failed to create credentials', {
                        responseData: responseData ? JSON.stringify(responseData, null, 2) : null
                    });
                    await logCtx.failed();
                    if (res) {
                        await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to create credentials'));
                    }
                    return;
                }
            }

            await logCtx.success();

            metrics.increment(metrics.Types.AUTH_SUCCESS, 1, {
                auth_mode: provider.auth_mode,
                provider: config.provider,
                providerConfigKey: config.unique_key,
                environmentId: environment.id
            });

            if (res) {
                await publisher.notifySuccess({
                    res,
                    wsClientId: channel,
                    providerConfigKey,
                    connectionId,
                    isPending: pending
                });
            }
            return;
        } catch (err) {
            if (err instanceof ConnectionCreationCappedError) {
                void logCtx.error(err.message);
                await logCtx.failed();
                void connectionCreationFailedHook(
                    {
                        connection: { connection_id: connectionId, provider_config_key: providerConfigKey, webhook_url_override: session.webhookUrlOverride },
                        environment,
                        account,
                        auth_mode: provider.auth_mode,
                        error: {
                            type: 'resource_capped',
                            description: err.message
                        },
                        operation: 'unknown'
                    },
                    account,
                    config
                );
                if (res) {
                    return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.ResourceCapped(err.message));
                }
                throw err;
            }

            const prettyError = stringifyError(err, { pretty: true });
            errorManager.report(err, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.AUTH,
                environmentId: session.environmentId,
                metadata: {
                    providerConfigKey,
                    connectionId
                }
            });

            void logCtx.error(prettyError, { error: err });
            await logCtx.failed();

            void connectionCreationFailedHook(
                {
                    connection: { connection_id: connectionId, provider_config_key: providerConfigKey, webhook_url_override: session.webhookUrlOverride },
                    environment,
                    account,
                    auth_mode: provider.auth_mode,
                    error: {
                        type: 'unknown',
                        description: prettyError
                    },
                    operation: 'unknown'
                },
                account,
                config
            );

            metrics.increment(metrics.Types.AUTH_FAILURE, 1, {
                auth_mode: 'OAUTH2',
                provider: config.provider,
                providerConfigKey: config.unique_key,
                environmentId: environment.id
            });

            if (res) {
                return publisher.notifyErr(res, channel, providerConfigKey, connectionId, {
                    type: 'unknown_err',
                    message: prettyError
                });
            }
        }
    }

    private async installPluginCallback(
        provider: ProviderInstallPlugin,
        config: ProviderConfig,
        session: OAuthSession,
        req: Request,
        res: Response,
        environment: DBEnvironment,
        account: DBTeam,
        logCtx: LogContext
    ) {
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;
        const channel = session.webSocketClientId;

        const callbackMetadata = getConnectionMetadataFromCallbackRequest(req.query, provider);

        const connectionConfig: Record<string, any> = {
            ...callbackMetadata,
            ...session.connectionConfig
        };

        const credentials: InstallPluginCredentials = {
            type: provider.auth_type,
            username: config.custom?.['username'],
            password: config.custom?.['password']
        };

        const connectionResponse = await testConnectionCredentials({ config, connectionConfig, connectionId, credentials, provider, logCtx });
        if (connectionResponse.isErr()) {
            void logCtx.error('Provided credentials are invalid');
            await logCtx.failed();
            res.status(400).send({ error: { code: 'connection_test_failed', message: connectionResponse.error.message } });
            return;
        }

        let connectSession: ConnectSessionAndEndUser | undefined;
        if (session.connectSessionId) {
            const connectSessionRes = await getConnectSession(db.knex, {
                id: session.connectSessionId,
                accountId: account.id,
                environmentId: environment.id
            });
            if (connectSessionRes.isErr()) {
                void logCtx.error('Failed to get session');
                await logCtx.failed();
                await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to get session'));
                return;
            }

            connectSession = connectSessionRes.value;
        }

        const queueCreatedWebhook = await prepareConnectionCreatedWebhook({
            account,
            environment,
            providerConfig: config,
            auth_mode: provider.auth_mode,
            endUser: connectSession?.connectSession.endUser ?? undefined
        });
        const upsertParams: Parameters<typeof connectionService.upsertConnection>[1] = {
            connectionId,
            providerConfigKey,
            parsedRawCredentials: credentials,
            connectionConfig,
            webhookUrlOverride: session.webhookUrlOverride,
            environmentId: session.environmentId
        };
        const [updatedConnection] = await db.knex.transaction(async (trx) => {
            const upserted = await connectionService.upsertConnection(trx, upsertParams);
            await queueCreatedWebhook?.(trx, upserted);
            return upserted;
        });

        if (!updatedConnection) {
            void logCtx.error('Failed to create connection');
            await logCtx.failed();
            await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to create connection'));
            return;
        }

        const customValidationResponse = await validateConnection({
            connection: updatedConnection.connection,
            config,
            account,
            environment,
            logCtx
        });

        if (customValidationResponse.isErr()) {
            void logCtx.error('Connection failed custom validation', { error: customValidationResponse.error });

            const message = await handleValidateConnectionFailure({
                operation: updatedConnection.operation,
                connection: updatedConnection.connection,
                config,
                account,
                environment,
                provider,
                error: customValidationResponse.error,
                logCtx
            });

            await logCtx.failed();

            await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.FailedCredentialsCheck(message));
            return;
        }

        if (connectSession) {
            await syncEndUserToConnection(db.knex, {
                connectSession: connectSession.connectSession,
                connection: updatedConnection.connection,
                account,
                environment
            });
        }

        void logCtx.debug('Install plugin connection successful', {
            providerConfigKey,
            connectionId
        });

        await logCtx.enrichOperation({ connectionId: updatedConnection.connection.id, connectionName: updatedConnection.connection.connection_id });
        noteConnectionUpsert(req, {
            operation: updatedConnection.operation,
            connectionId: updatedConnection.connection.connection_id,
            providerConfigKey: updatedConnection.connection.provider_config_key,
            account: { id: account.id, uuid: account.uuid },
            environment: { uuid: environment.uuid, name: environment.name },
            endUser: connectSession?.connectSession.endUser ?? undefined,
            authType: oauthAuthType(session)
        });

        void connectionCreatedHook(
            {
                connection: updatedConnection.connection,
                environment,
                account,
                auth_mode: provider.auth_mode,
                operation: updatedConnection.operation,
                endUser: connectSession?.connectSession.endUser ?? undefined
            },
            account,
            config,
            logContextGetter,
            { initiateSync: true, runPostConnectionScript: true, webhookQueued: Boolean(queueCreatedWebhook) }
        );

        await logCtx.success();

        await publisher.notifySuccess({
            res,
            wsClientId: channel,
            providerConfigKey,
            connectionId
        });
    }

    private async oauth1Callback(
        provider: Provider,
        config: ProviderConfig,
        session: OAuthSession,
        req: Request,
        res: Response,
        environment: DBEnvironment,
        account: DBTeam,
        logCtx: LogContext
    ) {
        const { oauth_token, oauth_verifier } = req.query;
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;
        const channel = session.webSocketClientId;
        const metadata = getConnectionMetadataFromCallbackRequest(req.query, provider);

        if (!oauth_token || !oauth_verifier) {
            const error = WSErrBuilder.InvalidCallbackOAuth1();
            void logCtx.error(error.message);
            await logCtx.failed();

            void connectionCreationFailedHook(
                {
                    connection: { connection_id: connectionId, provider_config_key: providerConfigKey, webhook_url_override: session.webhookUrlOverride },
                    environment,
                    account,
                    auth_mode: provider.auth_mode,
                    error: {
                        type: 'invalid_callback',
                        description: error.message
                    },
                    operation: 'unknown'
                },
                account,
                config
            );

            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
        }

        const oauth_token_secret = session.requestTokenSecret!;

        const oAuth1Client = new OAuth1Client(config, provider, '');
        oAuth1Client
            .getOAuthAccessToken(oauth_token as string, oauth_token_secret, oauth_verifier as string)
            .then(async (accessTokenResult) => {
                const parsedAccessTokenResult = connectionService.parseRawCredentials(accessTokenResult, 'OAUTH1');

                const connectionConfig = {
                    ...metadata,
                    ...Object.keys(session.connectionConfig).reduce<Record<string, any>>((acc, key) => {
                        if (session.connectionConfig[key] !== '') {
                            acc[key] = session.connectionConfig[key];
                        } else if (key in metadata) {
                            acc[key] = metadata[key];
                        } else {
                            acc[key] = '';
                        }
                        return acc;
                    }, {})
                };

                let connectSession: ConnectSessionAndEndUser | undefined;
                if (session.connectSessionId) {
                    const connectSessionRes = await getConnectSession(db.knex, {
                        id: session.connectSessionId,
                        accountId: account.id,
                        environmentId: environment.id
                    });
                    if (connectSessionRes.isErr()) {
                        void logCtx.error('Failed to get session');
                        await logCtx.failed();
                        return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to get session'));
                    }
                    connectSession = connectSessionRes.value;
                }

                const tags = connectSession?.connectSession.tags;

                const queueCreatedWebhook = await prepareConnectionCreatedWebhook({
                    account,
                    environment,
                    providerConfig: config,
                    auth_mode: provider.auth_mode,
                    endUser: connectSession?.connectSession.endUser ?? undefined
                });
                const upsertParams: Parameters<typeof connectionService.upsertConnection>[1] = {
                    connectionId,
                    providerConfigKey,
                    parsedRawCredentials: parsedAccessTokenResult,
                    connectionConfig,
                    webhookUrlOverride: session.webhookUrlOverride,
                    environmentId: environment.id,
                    tags
                };
                const [updatedConnection] = await db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.upsertConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                });

                if (!updatedConnection) {
                    void logCtx.error('Failed to create connection');
                    await logCtx.failed();
                    return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to create connection'));
                }

                const customValidationResponse = await validateConnection({
                    connection: updatedConnection.connection,
                    config,
                    account,
                    environment,
                    logCtx
                });

                if (customValidationResponse.isErr()) {
                    void logCtx.error('Connection failed custom validation', { error: customValidationResponse.error });

                    const message = await handleValidateConnectionFailure({
                        operation: updatedConnection.operation,
                        connection: updatedConnection.connection,
                        config,
                        account,
                        environment,
                        provider,
                        error: customValidationResponse.error,
                        logCtx
                    });

                    await logCtx.failed();

                    if (res) {
                        await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.FailedCredentialsCheck(message));
                    }
                    return;
                }

                if (connectSession) {
                    await syncEndUserToConnection(db.knex, {
                        connectSession: connectSession.connectSession,
                        connection: updatedConnection.connection,
                        account,
                        environment
                    });
                }

                void logCtx.info('OAuth connection was successful', { url: session.callbackUrl, providerConfigKey });

                await logCtx.enrichOperation({
                    connectionId: updatedConnection.connection.id,
                    connectionName: updatedConnection.connection.connection_id
                });
                const initiateSync = true;
                const runPostConnectionScript = true;
                noteConnectionUpsert(req, {
                    operation: updatedConnection.operation,
                    connectionId: updatedConnection.connection.connection_id,
                    providerConfigKey: updatedConnection.connection.provider_config_key,
                    account: { id: account.id, uuid: account.uuid },
                    environment: { uuid: environment.uuid, name: environment.name },
                    endUser: connectSession?.connectSession.endUser ?? undefined,
                    authType: oauthAuthType(session)
                });

                void connectionCreatedHook(
                    {
                        connection: updatedConnection.connection,
                        environment,
                        account,
                        auth_mode: provider.auth_mode,
                        operation: updatedConnection.operation,
                        endUser: connectSession?.connectSession.endUser ?? undefined
                    },
                    account,
                    config,
                    logContextGetter,
                    { initiateSync, runPostConnectionScript, webhookQueued: Boolean(queueCreatedWebhook) }
                );
                await logCtx.success();

                metrics.increment(metrics.Types.AUTH_SUCCESS, 1, {
                    auth_mode: provider.auth_mode,
                    provider: config.provider,
                    providerConfigKey: config.unique_key,
                    environmentId: environment.id
                });

                return publisher.notifySuccess({
                    res,
                    wsClientId: channel,
                    providerConfigKey,
                    connectionId
                });
            })
            .catch(async (err: unknown) => {
                if (err instanceof ConnectionCreationCappedError) {
                    void logCtx.error(err.message);
                    await logCtx.failed();
                    void connectionCreationFailedHook(
                        {
                            connection: {
                                connection_id: connectionId,
                                provider_config_key: providerConfigKey,
                                webhook_url_override: session.webhookUrlOverride
                            },
                            environment,
                            account,
                            auth_mode: provider.auth_mode,
                            error: {
                                type: 'resource_capped',
                                description: err.message
                            },
                            operation: 'unknown'
                        },
                        account,
                        config
                    );
                    return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.ResourceCapped(err.message));
                }

                errorManager.report(err, {
                    source: ErrorSourceEnum.PLATFORM,
                    operation: LogActionEnum.AUTH,
                    environmentId: session.environmentId,
                    metadata: {
                        ...metadata,
                        providerConfigKey: session.providerConfigKey,
                        connectionId: session.connectionId
                    }
                });
                const prettyError = stringifyError(err, { pretty: true });

                const error = WSErrBuilder.UnknownError();
                void logCtx.error(error.message);
                await logCtx.failed();

                void connectionCreationFailedHook(
                    {
                        connection: { connection_id: connectionId, provider_config_key: providerConfigKey, webhook_url_override: session.webhookUrlOverride },
                        environment,
                        account,
                        auth_mode: provider.auth_mode,
                        error: {
                            type: 'unknown',
                            description: error.message + '\n' + prettyError
                        },
                        operation: 'unknown'
                    },
                    account,
                    config
                );
                metrics.increment(metrics.Types.AUTH_FAILURE, 1, {
                    auth_mode: 'OAUTH1',
                    provider: config.provider,
                    providerConfigKey: config.unique_key,
                    environmentId: environment.id
                });

                return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError(prettyError));
            });
    }

    private async mcpGenericCallback(
        provider: ProviderMcpOAuth2Generic,
        config: ProviderConfig,
        session: OAuthSession,
        req: Request,
        res: Response,
        environment: DBEnvironment,
        account: DBTeam,
        logCtx: LogContext
    ) {
        const authorizationCode = req.query['code'] as string | undefined;
        const providerConfigKey = session.providerConfigKey;
        const connectionId = session.connectionId;
        const channel = session.webSocketClientId;

        const metadataStr = session.connectionConfig['oauth_metadata'];
        const clientInfoStr = session.connectionConfig['oauth_client_info'];
        const resourceUrl = session.connectionConfig['oauth_resource_url'];
        const codeVerifier = session.connectionConfig['oauth_code_verifier'];
        const mcpServerUrl = session.connectionConfig['mcp_server_url'];

        // The registered client secret goes to the encrypted credentials, never to connection_config or logs
        const { mcp_oauth_client_secret: encryptedClientSecret, ...connectionConfig } = session.connectionConfig;

        if (!metadataStr || !clientInfoStr || !codeVerifier || !mcpServerUrl) {
            const error = WSErrBuilder.InvalidConnectionConfig('oauth_session_data', JSON.stringify(connectionConfig));
            void logCtx.error(error.message);
            await logCtx.failed();
            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
        }

        try {
            const metadata = OAuthMetadataSchema.parse(JSON.parse(metadataStr));
            const authorizationResponseIssuer = req.query['iss'];
            if (authorizationResponseIssuer !== undefined && typeof authorizationResponseIssuer !== 'string') {
                throw new MalformedAuthorizationResponseIssuerError();
            }

            if (!authorizationCode) {
                // exchangeAuthorization() validates iss when exchanging a code, but error callbacks
                // never reach it. Validate here before displaying attacker-controlled error fields.
                // https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/migration/upgrade-to-v2.md#authorization-server-mix-up-defense-rfc-9207--rfc-8414-33--action-required
                validateAuthorizationResponseIssuer({
                    iss: authorizationResponseIssuer,
                    expectedIssuer: metadata.issuer,
                    issParameterSupported: metadata.authorization_response_iss_parameter_supported === true
                });

                const providerContext = WSErrBuilder.getProviderErrorContextFromQuery(req.query as Record<string, unknown>);
                const error = WSErrBuilder.InvalidCallbackOAuth2(providerContext);
                void logCtx.error(error.message);
                await logCtx.failed();
                return publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
            }

            const clientSecret = encryptedClientSecret ? genericMcpClient.decryptMcpClientSecret(encryptedClientSecret) : undefined;
            const clientInformation = genericMcpClient.parseMcpClientInformation(clientInfoStr, clientSecret);
            const resource = resourceUrl ? new URL(resourceUrl) : undefined;

            const redirectUri = await environmentService.getOauthCallbackUrl(session.environmentId);

            const tokens: OAuthTokens = await exchangeAuthorization(mcpServerUrl, {
                metadata,
                clientInformation,
                authorizationCode,
                codeVerifier,
                redirectUri,
                ...(resource && { resource }),
                ...(authorizationResponseIssuer !== undefined ? { iss: authorizationResponseIssuer } : {}),
                fetchFn: genericMcpClient.mcpOAuthFetch
            });

            const parsedRawCredentials: OAuth2Credentials = {
                type: 'OAUTH2',
                access_token: tokens.access_token,
                refresh_token: tokens.refresh_token || undefined,
                expires_at: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : undefined,
                raw: tokens,
                ...(clientSecret && { config_override: { client_secret: clientSecret } })
            };

            let connectSession: ConnectSessionAndEndUser | undefined;
            if (session.connectSessionId) {
                const connectSessionRes = await getConnectSession(db.knex, {
                    id: session.connectSessionId,
                    accountId: account.id,
                    environmentId: environment.id
                });
                if (connectSessionRes.isErr()) {
                    void logCtx.error('Failed to get session');
                    await logCtx.failed();
                    await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to get session'));
                    return;
                }
                connectSession = connectSessionRes.value;
            }

            const tags = connectSession?.connectSession.tags;

            const queueCreatedWebhook = await prepareConnectionCreatedWebhook({
                account,
                environment,
                providerConfig: config,
                auth_mode: provider.auth_mode,
                endUser: connectSession?.connectSession.endUser ?? undefined
            });
            const upsertParams: Parameters<typeof connectionService.upsertConnection>[1] = {
                connectionId,
                providerConfigKey,
                parsedRawCredentials,
                connectionConfig,
                webhookUrlOverride: session.webhookUrlOverride,
                environmentId: session.environmentId,
                tags
            };
            const [updatedConnection] = await db.knex.transaction(async (trx) => {
                const upserted = await connectionService.upsertConnection(trx, upsertParams);
                await queueCreatedWebhook?.(trx, upserted);
                return upserted;
            });

            if (!updatedConnection) {
                void logCtx.error('Failed to create connection');
                await logCtx.failed();
                await publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to create connection'));
                return;
            }

            if (connectSession) {
                await syncEndUserToConnection(db.knex, {
                    connectSession: connectSession.connectSession,
                    connection: updatedConnection.connection,
                    account,
                    environment
                });
            }

            if (updatedConnection) {
                noteConnectionUpsert(req, {
                    operation: updatedConnection.operation,
                    connectionId: updatedConnection.connection.connection_id,
                    providerConfigKey: updatedConnection.connection.provider_config_key,
                    account: { id: account.id, uuid: account.uuid },
                    environment: { uuid: environment.uuid, name: environment.name },
                    endUser: connectSession?.connectSession.endUser ?? undefined,
                    authType: oauthAuthType(session)
                });

                void connectionCreatedHook(
                    {
                        connection: updatedConnection.connection,
                        environment,
                        account,
                        auth_mode: provider.auth_mode,
                        operation: updatedConnection.operation || 'unknown',
                        endUser: connectSession?.connectSession.endUser ?? undefined
                    },
                    account,
                    config,
                    logContextGetter,
                    { webhookQueued: Boolean(queueCreatedWebhook) }
                );
            }

            await logCtx.success();

            metrics.increment(metrics.Types.AUTH_SUCCESS, 1, {
                auth_mode: 'MCP_OAUTH2_GENERIC',
                provider: config.provider,
                providerConfigKey: config.unique_key,
                environmentId: environment.id
            });

            await publisher.notifySuccess({
                res,
                wsClientId: channel,
                providerConfigKey,
                connectionId
            });
        } catch (err) {
            if (err instanceof ConnectionCreationCappedError) {
                void logCtx.error(err.message);
                await logCtx.failed();
                void connectionCreationFailedHook(
                    {
                        connection: { connection_id: connectionId, provider_config_key: providerConfigKey, webhook_url_override: session.webhookUrlOverride },
                        environment,
                        account,
                        auth_mode: provider.auth_mode,
                        error: {
                            type: 'resource_capped',
                            description: err.message
                        },
                        operation: 'unknown'
                    },
                    account,
                    config
                );
                return publisher.notifyErr(res, channel, providerConfigKey, connectionId, WSErrBuilder.ResourceCapped(err.message));
            }

            const prettyError = stringifyError(err, { pretty: true });
            const invalidAuthorizationResponseIssuer = err instanceof MalformedAuthorizationResponseIssuerError || IssuerMismatchError.isInstance(err);
            const publicError = invalidAuthorizationResponseIssuer ? WSErrBuilder.InvalidAuthorizationResponseIssuer() : WSErrBuilder.UnknownError(prettyError);
            const connectionErrorDescription = invalidAuthorizationResponseIssuer ? 'Invalid OAuth authorization response issuer' : prettyError;

            errorManager.report(err, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.AUTH,
                environmentId: session.environmentId,
                metadata: {
                    providerConfigKey: session.providerConfigKey,
                    connectionId: session.connectionId
                }
            });

            void logCtx.error('Unknown error', { error: err });
            await logCtx.failed();

            void connectionCreationFailedHook(
                {
                    connection: { connection_id: connectionId, provider_config_key: providerConfigKey, webhook_url_override: session.webhookUrlOverride },
                    environment,
                    account,
                    auth_mode: provider.auth_mode,
                    error: {
                        type: 'unknown',
                        description: connectionErrorDescription
                    },
                    operation: 'unknown'
                },
                account,
                config
            );

            metrics.increment(metrics.Types.AUTH_FAILURE, 1, {
                auth_mode: 'MCP_OAUTH2_GENERIC',
                provider: config.provider,
                providerConfigKey: config.unique_key,
                environmentId: environment.id
            });

            return publisher.notifyErr(res, channel, providerConfigKey, connectionId, publicError);
        }
    }

    private async passesInterpolationParamsCheck({
        provider,
        connectionConfig,
        tokenUrl,
        logCtx,
        channel,
        providerConfigKey,
        connectionId,
        res
    }: {
        provider: ProviderOAuth2 | ProviderMcpOAUTH2;
        connectionConfig: Record<string, string>;
        tokenUrl?: string;
        logCtx: LogContext;
        channel: string | undefined;
        providerConfigKey: string;
        connectionId: string;
        res: Response;
    }): Promise<boolean> {
        if (missesInterpolationParam(provider.authorization_url!, connectionConfig)) {
            const error = WSErrBuilder.InvalidConnectionConfig(provider.authorization_url!, JSON.stringify(connectionConfig));

            void logCtx.error(error.message, { connectionConfig });
            await logCtx.failed();

            await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
            return false;
        }

        if (tokenUrl && missesInterpolationParam(tokenUrl, connectionConfig)) {
            const error = WSErrBuilder.InvalidConnectionConfig(tokenUrl, JSON.stringify(connectionConfig));
            void logCtx.error(error.message, { connectionConfig });
            await logCtx.failed();

            await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
            return false;
        }

        if (provider.authorization_params && missesInterpolationParamInObject(provider.authorization_params, connectionConfig)) {
            const error = WSErrBuilder.InvalidConnectionConfig('authorization_params', JSON.stringify(connectionConfig));
            void logCtx.error(error.message, { connectionConfig });
            await logCtx.failed();

            await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
            return false;
        }

        if (provider.token_params && missesInterpolationParamInObject(provider.token_params, connectionConfig)) {
            const error = WSErrBuilder.InvalidConnectionConfig('token_params', JSON.stringify(connectionConfig));
            void logCtx.error(error.message, { connectionConfig });
            await logCtx.failed();

            await publisher.notifyErr(res, channel, providerConfigKey, connectionId, error);
            return false;
        }

        return true;
    }
}

export default new OAuthController();
