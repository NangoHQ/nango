import db from '@nangohq/database';
import { envs, logContextGetter } from '@nangohq/logs';
import {
    accountService,
    configService,
    ConnectionCreationCappedError,
    connectionService,
    errorManager,
    generateSlackConnectionId,
    getProvider,
    githubAppClient,
    NangoError
} from '@nangohq/shared';
import { flags, zodErrorToHTTP } from '@nangohq/utils';

import { webhookUrlSchema } from '../helpers/validation.js';
import { noteConnectionUpsert } from '../hooks/auditConnection.js';
import { preConnectionDeletion } from '../hooks/connection/on/pre-connection-deletion.js';
import { connectionCreated as connectionCreatedHook, connectionRefreshSuccess, prepareConnectionCreatedWebhook } from '../hooks/hooks.js';
import { slackService } from '../services/slack.js';
import { requireEnvironment } from '../utils/asyncWrapper.js';
import { getOrchestrator } from '../utils/utils.js';

import type { RequestLocals } from '../utils/express.js';
import type {
    ApiKeyCredentials,
    BasicApiCredentials,
    ConnectionConfig,
    ConnectionUpsertResponse,
    OAuth1Credentials,
    OAuth2ClientCredentials,
    OAuth2Credentials,
    ProviderGithubApp,
    ProviderOAuth2,
    TbaCredentials
} from '@nangohq/types';
import type { NextFunction, Request, Response } from 'express';

const orchestrator = getOrchestrator();

class ConnectionController {
    async deleteAdminConnection(req: Request, res: Response<any, RequestLocals>, next: NextFunction) {
        try {
            if (!flags.hasAdminCapabilities || !envs.NANGO_ADMIN_UUID) {
                res.status(400).send({ error: { code: 'feature_disabled', message: 'Admin capabilities are not enabled' } });
                return;
            }

            const { account } = res.locals;
            const environment = requireEnvironment(req, res);
            if (!environment) {
                return;
            }
            const connectionId = req.params['connectionId'] as string;
            const expectedConnectionId = generateSlackConnectionId(account.uuid, environment.id);

            if (connectionId !== expectedConnectionId) {
                res.status(403).json({ error: { code: 'forbidden', message: 'You do not have permission to perform this action' } });
                return;
            }

            const integration_key = envs.NANGO_SLACK_INTEGRATION_KEY;
            const env = 'prod';

            const info = await accountService.getAccountAndEnvironmentIdByUUID(envs.NANGO_ADMIN_UUID, env);
            const {
                success,
                error,
                response: connection
            } = await connectionService.getConnection(connectionId, integration_key, info?.environmentId as number);

            if (!success) {
                errorManager.errResFromNangoErr(res, error);

                return;
            }

            if (connection == null) {
                const error = new NangoError('unknown_connection', { connectionId, providerConfigKey: integration_key, environmentName: environment.name });
                errorManager.errResFromNangoErr(res, error);

                return;
            }

            await preConnectionDeletion({
                team: account,
                environment,
                connection,
                logContextGetter
            });
            await db.knex.transaction(async (trx) => {
                const count = await connectionService.deleteConnection(trx, {
                    connection,
                    providerConfigKey: integration_key,
                    environmentId: info!.environmentId,
                    deletedAt: new Date()
                });
                if (count > 0) {
                    await connectionService.deleteFunctionsOfConnection(trx, { connection, orchestrator });
                }
            });
            await connectionService.afterConnectionDeleted({ connection, environmentId: info!.environmentId, orchestrator, slackService });

            // Kill all notifications associated with this env
            await slackService.closeAllOpenNotificationsForEnv(environment.id);

            res.status(204).send();
        } catch (err) {
            next(err);
        }
    }

    /**
     * @deprecated
     */
    async setMetadataLegacy(req: Request, res: Response<any, RequestLocals>, next: NextFunction) {
        try {
            const environment = requireEnvironment(req, res);
            if (!environment) {
                return;
            }
            const connectionId = (req.params['connectionId'] as string) || (req.get('Connection-Id') as string);
            const providerConfigKey = (req.query['provider_config_key'] as string) || (req.get('Provider-Config-Key') as string);

            const { success, error, response: connection } = await connectionService.getConnection(connectionId, providerConfigKey, environment.id);

            if (!success) {
                errorManager.errResFromNangoErr(res, error);

                return;
            }

            if (!connection || !connection.id) {
                const error = new NangoError('unknown_connection', { connectionId, providerConfigKey, environmentName: environment.name });
                errorManager.errResFromNangoErr(res, error);

                return;
            }

            await db.knex.transaction(async (trx) => {
                await connectionService.replaceMetadata([connection.id], req.body, trx);
            });

            res.status(201).send(req.body);
        } catch (err) {
            next(err);
        }
    }

    /**
     * @deprecated
     */
    async updateMetadataLegacy(req: Request, res: Response<any, RequestLocals>, next: NextFunction) {
        try {
            const environment = requireEnvironment(req, res);
            if (!environment) {
                return;
            }
            const connectionId = (req.params['connectionId'] as string) || (req.get('Connection-Id') as string);
            const providerConfigKey = (req.query['provider_config_key'] as string) || (req.get('Provider-Config-Key') as string);

            const { success, error, response: connection } = await connectionService.getConnection(connectionId, providerConfigKey, environment.id);

            if (!success) {
                errorManager.errResFromNangoErr(res, error);

                return;
            }

            if (!connection) {
                const error = new NangoError('unknown_connection', { connectionId, providerConfigKey, environmentName: environment.name });
                errorManager.errResFromNangoErr(res, error);

                return;
            }

            await connectionService.updateMetadata([connection], req.body);

            res.status(200).send(req.body);
        } catch (err) {
            next(err);
        }
    }

    async createConnection(req: Request, res: Response<any, RequestLocals>, next: NextFunction) {
        try {
            const { account } = res.locals;
            const environment = requireEnvironment(req, res);
            if (!environment) {
                return;
            }
            const { provider_config_key, metadata, connection_config } = req.body;

            const connectionId = (req.body['connection_id'] as string) || connectionService.generateConnectionId();

            if (!provider_config_key) {
                errorManager.errRes(res, 'missing_provider_config');
                return;
            }

            const webhookUrlValidation = webhookUrlSchema.safeParse(req.body['webhook_url_override']);
            if (!webhookUrlValidation.success) {
                res.status(400).send({ error: { code: 'invalid_body', errors: zodErrorToHTTP(webhookUrlValidation.error) } });
                return;
            }

            // z.url() already trims; '' (no override) and undefined both normalize to null.
            const webhookUrlOverride = webhookUrlValidation.data || null;

            const integration = await configService.getProviderConfig(provider_config_key, environment.id);
            if (!integration) {
                const error = new NangoError('unknown_provider_config', { providerConfigKey: provider_config_key, environmentName: environment.name });
                errorManager.errResFromNangoErr(res, error);
                return;
            }

            const providerName = integration.provider;

            const provider = getProvider(providerName);
            if (!provider) {
                res.status(404).send({ error: { code: 'unknown_provider_template' } });
                return;
            }

            const queueCreatedWebhook = await prepareConnectionCreatedWebhook({
                account,
                environment,
                providerConfig: integration,
                auth_mode: provider.auth_mode,
                endUser: undefined
            });
            let updatedConnection: ConnectionUpsertResponse | undefined;

            let runHook = false;

            if (provider.auth_mode === 'OAUTH2') {
                const { access_token, refresh_token, expires_at, expires_in, no_expiration: noExpiration } = req.body;

                const { expires_at: parsedExpiresAt } = connectionService.parseRawCredentials(
                    { access_token, refresh_token, expires_at, expires_in },
                    provider.auth_mode,
                    provider as ProviderOAuth2
                ) as OAuth2Credentials;

                if (!access_token) {
                    errorManager.errRes(res, 'missing_access_token');
                    return;
                }

                if (!parsedExpiresAt && noExpiration !== true) {
                    errorManager.errRes(res, 'missing_expires_at');
                    return;
                }

                if (parsedExpiresAt && isNaN(parsedExpiresAt.getTime())) {
                    errorManager.errRes(res, 'invalid_expires_at');
                    return;
                }

                const oAuthCredentials: OAuth2Credentials = {
                    type: provider.auth_mode,
                    access_token,
                    refresh_token,
                    expires_at: expires_at || parsedExpiresAt,
                    raw: req.body.raw || req.body
                };
                const connectionConfig: Record<string, any> = { ...connection_config };

                if (req.body['oauth_client_id_override']) {
                    oAuthCredentials.config_override = {
                        client_id: req.body['oauth_client_id_override']
                    };
                }

                if (req.body['oauth_client_secret_override']) {
                    oAuthCredentials.config_override = {
                        ...oAuthCredentials.config_override,
                        client_secret: req.body['oauth_client_secret_override']
                    };
                }

                if (connectionConfig['oauth_scopes_override']) {
                    const scopesOverride = connectionConfig['oauth_scopes_override'];
                    connectionConfig['oauth_scopes_override'] = !Array.isArray(scopesOverride) ? scopesOverride.split(',') : scopesOverride;
                }

                const connCreatedHook = (res: ConnectionUpsertResponse) => {
                    noteConnectionUpsert(req, {
                        operation: res.operation,
                        connectionId: res.connection.connection_id,
                        providerConfigKey: res.connection.provider_config_key,
                        account: { id: account.id, uuid: account.uuid },
                        environment: { uuid: environment.uuid, name: environment.name },
                        endUser: undefined
                    });
                    void connectionCreatedHook(
                        {
                            connection: res.connection,
                            environment,
                            account,
                            auth_mode: 'OAUTH2',
                            operation: res.operation,
                            endUser: undefined
                        },
                        account,
                        integration,
                        logContextGetter,
                        { webhookQueued: Boolean(queueCreatedWebhook) }
                    );
                };

                const upsertParams: Parameters<typeof connectionService.importOAuthConnection>[1] = {
                    connectionId,
                    providerConfigKey: provider_config_key,
                    metadata,
                    environment,
                    connectionConfig,
                    webhookUrlOverride,
                    parsedRawCredentials: oAuthCredentials
                };
                const [imported] = await db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.importOAuthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                });

                if (imported) {
                    connCreatedHook(imported);
                    updatedConnection = imported;
                }
            } else if (provider.auth_mode === 'OAUTH2_CC') {
                const { access_token, oauth_client_id_override, oauth_client_secret_override, expires_at } = req.body;

                if (!access_token) {
                    errorManager.errRes(res, 'missing_access_token');
                    return;
                }

                const { expires_at: parsedExpiresAt } = connectionService.parseRawCredentials(
                    { access_token, expires_at },
                    provider.auth_mode
                ) as OAuth2ClientCredentials;

                if (parsedExpiresAt && isNaN(parsedExpiresAt.getTime())) {
                    errorManager.errRes(res, 'invalid_expires_at');
                    return;
                }

                const oAuthCredentials: OAuth2ClientCredentials = {
                    type: provider.auth_mode,
                    token: access_token,
                    expires_at: parsedExpiresAt,
                    client_id: oauth_client_id_override,
                    client_secret: oauth_client_secret_override,
                    raw: req.body.raw || req.body
                };

                const connectionConfig: Record<string, any> = { ...connection_config };

                if (connectionConfig['oauth_scopes_override']) {
                    const scopesOverride = connectionConfig['oauth_scopes_override'];
                    connectionConfig['oauth_scopes_override'] = !Array.isArray(scopesOverride) ? scopesOverride.split(',') : scopesOverride;
                }

                const connCreatedHook = (res: ConnectionUpsertResponse) => {
                    noteConnectionUpsert(req, {
                        operation: res.operation,
                        connectionId: res.connection.connection_id,
                        providerConfigKey: res.connection.provider_config_key,
                        account: { id: account.id, uuid: account.uuid },
                        environment: { uuid: environment.uuid, name: environment.name },
                        endUser: undefined
                    });
                    void connectionCreatedHook(
                        {
                            connection: res.connection,
                            environment,
                            account,
                            auth_mode: 'OAUTH2_CC',
                            operation: res.operation,
                            endUser: undefined
                        },
                        account,
                        integration,
                        logContextGetter,
                        { webhookQueued: Boolean(queueCreatedWebhook) }
                    );
                };

                const upsertParams: Parameters<typeof connectionService.importOAuthConnection>[1] = {
                    connectionId,
                    providerConfigKey: provider_config_key,
                    metadata,
                    environment,
                    connectionConfig,
                    webhookUrlOverride,
                    parsedRawCredentials: oAuthCredentials
                };
                const [imported] = await db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.importOAuthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                });

                if (imported) {
                    connCreatedHook(imported);
                    updatedConnection = imported;
                }
            } else if (provider.auth_mode === 'OAUTH1') {
                const { oauth_token, oauth_token_secret } = req.body;

                if (!oauth_token) {
                    errorManager.errRes(res, 'missing_oauth_token');
                    return;
                }

                if (!oauth_token_secret) {
                    errorManager.errRes(res, 'missing_oauth_token_secret');
                    return;
                }

                const oAuthCredentials: OAuth1Credentials = {
                    type: provider.auth_mode,
                    oauth_token,
                    oauth_token_secret,
                    raw: req.body.raw || req.body
                };

                const connCreatedHook = (res: ConnectionUpsertResponse) => {
                    noteConnectionUpsert(req, {
                        operation: res.operation,
                        connectionId: res.connection.connection_id,
                        providerConfigKey: res.connection.provider_config_key,
                        account: { id: account.id, uuid: account.uuid },
                        environment: { uuid: environment.uuid, name: environment.name },
                        endUser: undefined
                    });
                    void connectionCreatedHook(
                        {
                            connection: res.connection,
                            environment,
                            account,
                            auth_mode: 'OAUTH1',
                            operation: res.operation,
                            endUser: undefined
                        },
                        account,
                        integration,
                        logContextGetter,
                        { webhookQueued: Boolean(queueCreatedWebhook) }
                    );
                };

                const upsertParams: Parameters<typeof connectionService.importOAuthConnection>[1] = {
                    connectionId,
                    providerConfigKey: provider_config_key,
                    metadata,
                    environment,
                    connectionConfig: { ...connection_config },
                    webhookUrlOverride,
                    parsedRawCredentials: oAuthCredentials
                };
                const [imported] = await db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.importOAuthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                });

                if (imported) {
                    connCreatedHook(imported);
                    updatedConnection = imported;
                }
            } else if (provider.auth_mode === 'BASIC') {
                const { username, password } = req.body;

                if (!username) {
                    errorManager.errRes(res, 'missing_basic_username');
                    return;
                }

                const credentials: BasicApiCredentials = {
                    type: provider.auth_mode,
                    username,
                    password
                };

                const connCreatedHook = (res: ConnectionUpsertResponse) => {
                    noteConnectionUpsert(req, {
                        operation: res.operation,
                        connectionId: res.connection.connection_id,
                        providerConfigKey: res.connection.provider_config_key,
                        account: { id: account.id, uuid: account.uuid },
                        environment: { uuid: environment.uuid, name: environment.name },
                        endUser: undefined
                    });
                    void connectionCreatedHook(
                        {
                            connection: res.connection,
                            environment,
                            account,
                            auth_mode: 'BASIC',
                            operation: res.operation,
                            endUser: undefined
                        },
                        account,
                        integration,
                        logContextGetter,
                        { webhookQueued: Boolean(queueCreatedWebhook) }
                    );
                };
                const upsertParams: Parameters<typeof connectionService.importApiAuthConnection>[1] = {
                    connectionId,
                    providerConfigKey: provider_config_key,
                    metadata,
                    environment,
                    credentials,
                    connectionConfig: { ...connection_config },
                    webhookUrlOverride
                };
                const [imported] = await db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.importApiAuthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                });

                if (imported) {
                    connCreatedHook(imported);
                    updatedConnection = imported;
                }
            } else if (provider.auth_mode === 'API_KEY') {
                const { api_key: apiKey } = req.body;

                if (!apiKey) {
                    errorManager.errRes(res, 'missing_api_key');
                    return;
                }

                const credentials: ApiKeyCredentials = {
                    type: provider.auth_mode,
                    apiKey
                };

                const connCreatedHook = (res: ConnectionUpsertResponse) => {
                    noteConnectionUpsert(req, {
                        operation: res.operation,
                        connectionId: res.connection.connection_id,
                        providerConfigKey: res.connection.provider_config_key,
                        account: { id: account.id, uuid: account.uuid },
                        environment: { uuid: environment.uuid, name: environment.name },
                        endUser: undefined
                    });
                    void connectionCreatedHook(
                        {
                            connection: res.connection,
                            environment,
                            account,
                            auth_mode: 'API_KEY',
                            operation: res.operation,
                            endUser: undefined
                        },
                        account,
                        integration,
                        logContextGetter,
                        { webhookQueued: Boolean(queueCreatedWebhook) }
                    );
                };

                const upsertParams: Parameters<typeof connectionService.importApiAuthConnection>[1] = {
                    connectionId,
                    providerConfigKey: provider_config_key,
                    metadata,
                    environment,
                    connectionConfig: { ...connection_config },
                    webhookUrlOverride,
                    credentials
                };
                const [imported] = await db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.importApiAuthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                });

                if (imported) {
                    connCreatedHook(imported);
                    updatedConnection = imported;
                }
            } else if (provider.auth_mode === 'APP') {
                const { app_id, installation_id } = req.body;

                if (!app_id) {
                    errorManager.errRes(res, 'missing_app_id');
                    return;
                }

                if (!installation_id) {
                    errorManager.errRes(res, 'missing_installation_id');
                    return;
                }

                const connectionConfig: ConnectionConfig = {
                    installation_id,
                    app_id
                };

                const config = await configService.getProviderConfig(provider_config_key as string, environment.id);

                if (!config) {
                    errorManager.errRes(res, 'unknown_provider_config');
                    return;
                }

                const credentialsRes = await githubAppClient.createCredentials({
                    provider: provider as ProviderGithubApp,
                    integration: config,
                    connectionConfig
                });
                if (credentialsRes.isErr()) {
                    errorManager.errResFromNangoErr(res, credentialsRes.error);
                    return;
                }

                const upsertParams: Parameters<typeof connectionService.upsertConnection>[1] = {
                    connectionId,
                    providerConfigKey: provider_config_key,
                    parsedRawCredentials: credentialsRes.value,
                    connectionConfig,
                    webhookUrlOverride,
                    environmentId: environment.id,
                    metadata
                };
                const [imported] = await db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.upsertConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                });

                if (imported) {
                    updatedConnection = imported;
                    runHook = true;
                }
            } else if (provider.auth_mode === 'TBA') {
                const { token_id, token_secret } = req.body;

                const tbaCredentials: TbaCredentials = {
                    type: provider.auth_mode,
                    token_id,
                    token_secret,
                    config_override: {}
                };

                if ('oauth_client_id_override' in req.body) {
                    tbaCredentials.config_override!.client_id = req.body['oauth_client_id_override'];
                }

                if ('oauth_client_secret_override' in req.body) {
                    tbaCredentials.config_override!.client_secret = req.body['oauth_client_secret_override'];
                }

                const config = await configService.getProviderConfig(provider_config_key, environment.id);

                if (!config) {
                    errorManager.errRes(res, 'unknown_provider_config');
                    return;
                }

                if (!connection_config['accountId']) {
                    res.status(400).send({
                        error: { code: 'missing_account_id', message: 'Missing accountId in connection_config. This is required to create a TBA connection.' }
                    });

                    return;
                }

                const upsertParams: Parameters<typeof connectionService.upsertAuthConnection>[1] = {
                    connectionId,
                    providerConfigKey: provider_config_key,
                    credentials: tbaCredentials,
                    connectionConfig: {
                        ...connection_config,
                        oauth_client_id: config.oauth_client_id,
                        oauth_client_secret: config.oauth_client_secret
                    },
                    webhookUrlOverride,
                    metadata: metadata ?? null,
                    config,
                    environment
                };
                const [imported] = await db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.upsertAuthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                });

                if (imported) {
                    runHook = true;
                    updatedConnection = imported;
                }
            } else if (provider.auth_mode === 'NONE') {
                const upsertParams: Parameters<typeof connectionService.upsertUnauthConnection>[1] = {
                    connectionId,
                    providerConfigKey: provider_config_key,
                    environment,
                    metadata,
                    connectionConfig: { ...connection_config },
                    webhookUrlOverride
                };
                const [imported] = await db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.upsertUnauthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                });

                if (imported) {
                    updatedConnection = imported;
                    runHook = true;
                }
            } else {
                errorManager.errRes(res, 'unknown_oauth_type');
                return;
            }

            if (updatedConnection && runHook) {
                noteConnectionUpsert(req, {
                    operation: updatedConnection.operation,
                    connectionId: updatedConnection.connection.connection_id,
                    providerConfigKey: updatedConnection.connection.provider_config_key,
                    account: { id: account.id, uuid: account.uuid },
                    environment: { uuid: environment.uuid, name: environment.name },
                    endUser: undefined
                });
                void connectionCreatedHook(
                    {
                        connection: updatedConnection.connection,
                        environment,
                        account,
                        auth_mode: provider.auth_mode,
                        operation: updatedConnection.operation || 'unknown',
                        endUser: undefined
                    },
                    account,
                    integration,
                    logContextGetter,
                    { webhookQueued: Boolean(queueCreatedWebhook) }
                );
            }

            if (updatedConnection && updatedConnection.operation === 'override') {
                // If we updated the connection we assume the connection is now correct
                await connectionRefreshSuccess({ connection: updatedConnection.connection, config: integration });
            }

            res.status(201).send({
                ...req.body,
                connection_id: connectionId
            });
        } catch (err) {
            if (err instanceof ConnectionCreationCappedError) {
                res.status(err.status).send({ error: { code: 'resource_capped', message: err.message } });
                return;
            }
            next(err);
        }
    }
}

export default new ConnectionController();
