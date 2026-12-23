import * as z from 'zod';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { defaultOperationExpiration, logContextGetter } from '@nangohq/logs';
import {
    buildTagsFromEndUser,
    configService,
    ConnectionCreationCappedError,
    connectionService,
    EndUserMapper,
    getEncryptionManager,
    getProvider,
    githubAppClient,
    linkConnection,
    upsertEndUser
} from '@nangohq/shared';
import { requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { connectionFullToPublicApi } from '../../formatters/connection.js';
import {
    connectionCredentialsApiKeySchema,
    connectionCredentialsBasicSchema,
    connectionCredentialsGithubAppOverrideSchema,
    connectionCredentialsGithubAppSchema,
    connectionCredentialsOauth1Schema,
    connectionCredentialsOauth2CCSchema,
    connectionCredentialsOauth2Schema,
    connectionCredentialsTBASchema,
    connectionTagsSchema,
    endUserSchema,
    webhookUrlSchema
} from '../../helpers/validation.js';
import { noteConnectionUpsert } from '../../hooks/auditConnection.js';
import { handleValidateConnectionFailure, validateConnection } from '../../hooks/connection/on/validate-connection.js';
import { connectionCreated, connectionRefreshSuccess, prepareConnectionCreatedWebhook, testConnectionCredentials } from '../../hooks/hooks.js';
import { asyncWrapperWithEnvironment } from '../../utils/asyncWrapper.js';

import type {
    AuthOperationType,
    ConnectionConfig,
    ConnectionUpsertResponse,
    EndUser,
    GithubAppConfigOverride,
    PostPublicConnection,
    ProviderGithubApp
} from '@nangohq/types';
import type { Response } from 'express';

const schemaBody = z.strictObject({
    provider_config_key: z.string(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    connection_config: z
        .looseObject({
            oauth_scopes_override: z.string().array().optional()
        })
        .optional(),
    webhook_url_override: webhookUrlSchema,
    connection_id: z.string().optional(),
    credentials: z.discriminatedUnion('type', [
        z
            .strictObject({
                type: z.literal('OAUTH2')
            })
            .extend(connectionCredentialsOauth2Schema.shape),
        z
            .strictObject({
                type: z.literal('OAUTH2_CC')
            })
            .extend(connectionCredentialsOauth2CCSchema.shape),
        z
            .strictObject({
                type: z.literal('OAUTH1')
            })
            .extend(connectionCredentialsOauth1Schema.shape),
        z
            .strictObject({
                type: z.literal('API_KEY')
            })
            .extend(connectionCredentialsApiKeySchema.shape),
        z
            .strictObject({
                type: z.literal('BASIC')
            })
            .extend(connectionCredentialsBasicSchema.shape),
        z
            .strictObject({
                type: z.literal('NONE')
            })
            .strict(),
        z
            .strictObject({
                type: z.literal('TBA')
            })
            .extend(connectionCredentialsTBASchema.shape),
        z
            .strictObject({
                type: z.literal('APP')
            })
            .extend(connectionCredentialsGithubAppSchema.shape)
            .extend(connectionCredentialsGithubAppOverrideSchema.shape)
            .refine((creds) => (creds.private_key === undefined) === (creds.webhook_secret === undefined), {
                message: 'private_key and webhook_secret must be provided together',
                path: ['webhook_secret']
            })
            .transform(({ private_key, webhook_secret, ...rest }) =>
                private_key !== undefined && webhook_secret !== undefined ? { ...rest, private_key, webhook_secret } : rest
            ),
        z
            .strictObject({
                type: z.literal('CUSTOM')
            })
            .extend(connectionCredentialsGithubAppSchema.shape)
    ]),
    end_user: endUserSchema.optional(),
    tags: connectionTagsSchema.optional()
});

async function handleConnectionCreation<T>(res: Response, creation: Promise<T>): Promise<T | null> {
    try {
        return await creation;
    } catch (err) {
        if (err instanceof ConnectionCreationCappedError) {
            res.status(err.status).send({ error: { code: 'resource_capped', message: err.message } });
            return null;
        }
        throw err;
    }
}

export const postPublicConnection = asyncWrapperWithEnvironment<PostPublicConnection>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req);
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const valBody = schemaBody.safeParse(req.body);
    if (!valBody.success) {
        res.status(400).send({ error: { code: 'invalid_body', errors: zodErrorToHTTP(valBody.error) } });
        return;
    }

    const { environment, account } = res.locals;
    const body: PostPublicConnection['Body'] = valBody.data;
    const webhookUrlOverride = body.webhook_url_override ?? null;

    const integration = await configService.getProviderConfig(body.provider_config_key, environment.id);
    if (!integration) {
        res.status(404).send({ error: { code: 'not_found', message: 'Integration does not exist' } });
        return;
    }

    const providerName = integration.provider;

    const provider = getProvider(providerName);
    if (!provider) {
        res.status(404).send({ error: { code: 'not_found', message: 'Provider does not exist' } });
        return;
    }

    if (provider.auth_mode !== body.credentials.type) {
        res.status(400).send({ error: { code: 'invalid_body', message: `Provider ${provider.auth_mode} does not support ${body.credentials.type} auth` } });
        return;
    }

    const logCtx = await logContextGetter.create(
        {
            operation: { type: 'auth', action: 'create_connection' },
            meta: { authType: 'connection_api' },
            expiresAt: defaultOperationExpiration.auth(),
            integrationId: integration.id!,
            integrationName: integration.unique_key,
            providerName
        },
        { account, environment }
    );

    let updatedConnection: ConnectionUpsertResponse | undefined;

    const queueCreatedWebhook = await prepareConnectionCreatedWebhook({
        account,
        environment,
        providerConfig: integration,
        auth_mode: provider.auth_mode,
        endUser: undefined
    });
    const connCreatedHook = (res: ConnectionUpsertResponse) => {
        void connectionCreated(
            {
                connection: res.connection,
                environment,
                account,
                auth_mode: provider.auth_mode,
                operation: res.operation as unknown as AuthOperationType,
                endUser: undefined
            },
            account,
            integration,
            logContextGetter,
            { webhookQueued: Boolean(queueCreatedWebhook) }
        );
    };

    const connectionId = body.connection_id ?? connectionService.generateConnectionId();

    const endUserTags = body.end_user ? buildTagsFromEndUser(body.end_user, null) : {};
    const mergedTags = { ...endUserTags, ...body.tags };

    switch (body.credentials.type) {
        case 'OAUTH2':
        case 'OAUTH2_CC':
        case 'OAUTH1': {
            const upsertParams: Parameters<typeof connectionService.importOAuthConnection>[1] = {
                connectionId,
                providerConfigKey: body.provider_config_key,
                metadata: body.metadata || {},
                environment,
                connectionConfig: body.connection_config || {},
                webhookUrlOverride,
                parsedRawCredentials: { ...body.credentials, raw: body.credentials },
                tags: mergedTags
            };
            const creation = await handleConnectionCreation(
                res,
                db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.importOAuthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                })
            );
            if (!creation) {
                return;
            }
            const [imported] = creation;

            if (imported) {
                connCreatedHook(imported);
                updatedConnection = imported;
            }

            break;
        }
        case 'API_KEY':
        case 'BASIC': {
            // the testconnection only works with API_KEY, BASIC and TBA from this list
            const connectionConfig = body.connection_config || {};
            const connectionResponse = await testConnectionCredentials({
                config: integration,
                connectionConfig,
                connectionId,
                credentials: body.credentials,
                provider,
                logCtx
            });
            if (connectionResponse.isErr()) {
                void logCtx.error('Connection test failed', {
                    error: connectionResponse.error,
                    providerConfigKey: body.provider_config_key
                });
                await logCtx.failed();
                res.status(400).send({ error: { code: 'connection_test_failed', message: connectionResponse.error.message } });
                return;
            }

            const upsertParams: Parameters<typeof connectionService.importApiAuthConnection>[1] = {
                connectionId,
                providerConfigKey: body.provider_config_key,
                metadata: body.metadata || {},
                environment,
                credentials: body.credentials,
                connectionConfig,
                webhookUrlOverride,
                tags: mergedTags
            };
            const creation = await handleConnectionCreation(
                res,
                db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.importApiAuthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                })
            );
            if (!creation) {
                return;
            }
            const [imported] = creation;

            if (imported) {
                connCreatedHook(imported);
                updatedConnection = imported;
            }
            break;
        }
        case 'APP': {
            const connectionConfig: ConnectionConfig = {
                app_id: body.credentials.app_id,
                installation_id: body.credentials.installation_id
            };

            let configOverride: GithubAppConfigOverride | undefined;
            if (body.credentials.private_key !== undefined && body.credentials.webhook_secret !== undefined) {
                if (!(await getFlags().isGithubAppConnectionCredentialsEnabled())) {
                    void logCtx.error('Connection-level GitHub App credentials are not enabled', { providerConfigKey: body.provider_config_key });
                    await logCtx.failed();
                    res.status(400).send({
                        error: { code: 'invalid_body', message: 'Connection-level GitHub App credentials are not enabled for this account' }
                    });
                    return;
                }
                configOverride = {
                    private_key: Buffer.from(body.credentials.private_key).toString('base64'),
                    webhook_secret: body.credentials.webhook_secret
                };
            }

            const credentialsRes = await githubAppClient.createCredentials({
                provider: provider as ProviderGithubApp,
                integration,
                connectionConfig,
                configOverride
            });
            if (credentialsRes.isErr()) {
                void logCtx.error('GitHub App credentials creation failed (APP)', {
                    error: credentialsRes.error,
                    providerConfigKey: body.provider_config_key
                });
                await logCtx.failed();
                res.status(500).send({ error: { code: 'server_error', message: credentialsRes.error.message } });
                return;
            }

            const upsertParams: Parameters<typeof connectionService.upsertConnection>[1] = {
                connectionId,
                providerConfigKey: body.provider_config_key,
                parsedRawCredentials: credentialsRes.value,
                // Webhook lookup and dispatch of connection-level apps rely on these
                connectionConfig: configOverride ? { ...body.connection_config, ...connectionConfig } : body.connection_config || {},
                webhookUrlOverride,
                environmentId: environment.id,
                metadata: body.metadata || {},
                tags: mergedTags
            };
            const creation = await handleConnectionCreation(
                res,
                db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.upsertConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                })
            );
            if (!creation) {
                return;
            }
            const [imported] = creation;

            if (imported) {
                updatedConnection = imported;
                connCreatedHook(updatedConnection);
            }
            break;
        }
        case 'CUSTOM': {
            const connectionConfig: ConnectionConfig = {
                app_id: body.credentials.app_id,
                installation_id: body.credentials.installation_id,
                ...body.connection_config
            };

            const credentialsRes = await githubAppClient.createCredentials({
                provider: provider as ProviderGithubApp,
                integration,
                connectionConfig
            });
            if (credentialsRes.isErr()) {
                void logCtx.error('GitHub (App OAuth) credentials creation failed', {
                    error: credentialsRes.error,
                    providerConfigKey: body.provider_config_key
                });
                await logCtx.failed();
                res.status(500).send({ error: { code: 'server_error', message: credentialsRes.error.message } });
                return;
            }

            const upsertParams: Parameters<typeof connectionService.upsertConnection>[1] = {
                connectionId,
                providerConfigKey: body.provider_config_key,
                parsedRawCredentials: credentialsRes.value,
                connectionConfig: body.connection_config || {},
                webhookUrlOverride,
                environmentId: environment.id,
                metadata: body.metadata || {},
                tags: mergedTags
            };
            const creation = await handleConnectionCreation(
                res,
                db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.upsertConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                })
            );
            if (!creation) {
                return;
            }
            const [imported] = creation;

            if (imported) {
                updatedConnection = imported;
                connCreatedHook(updatedConnection);
            }
            break;
        }
        case 'TBA': {
            if (!body.connection_config || !body.connection_config['accountId']) {
                void logCtx.error('Missing accountId in connection_config for TBA');
                await logCtx.failed();
                res.status(400).send({
                    error: { code: 'invalid_body', message: 'Missing accountId in connection_config. This is required to create a TBA connection.' }
                });

                return;
            }

            const connectionConfig = body.connection_config || {};
            const connectionResponse = await testConnectionCredentials({
                config: integration,
                connectionConfig,
                connectionId,
                credentials: body.credentials,
                provider,
                logCtx
            });
            if (connectionResponse.isErr()) {
                void logCtx.error('Connection test failed (TBA)', {
                    error: connectionResponse.error,
                    providerConfigKey: body.provider_config_key
                });
                await logCtx.failed();
                res.status(400).send({ error: { code: 'connection_test_failed', message: connectionResponse.error.message } });
                return;
            }

            const upsertParams: Parameters<typeof connectionService.upsertAuthConnection>[1] = {
                connectionId,
                providerConfigKey: body.provider_config_key,
                credentials: body.credentials,
                connectionConfig: {
                    ...body.connection_config,
                    oauth_client_id: integration.oauth_client_id,
                    oauth_client_secret: integration.oauth_client_secret
                },
                webhookUrlOverride,
                metadata: body.metadata || {},
                config: integration,
                environment,
                tags: mergedTags
            };
            const creation = await handleConnectionCreation(
                res,
                db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.upsertAuthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                })
            );
            if (!creation) {
                return;
            }
            const [imported] = creation;

            if (imported) {
                updatedConnection = imported;
                connCreatedHook(updatedConnection);
            }
            break;
        }
        case 'NONE': {
            const upsertParams: Parameters<typeof connectionService.upsertUnauthConnection>[1] = {
                connectionId,
                providerConfigKey: body.provider_config_key,
                environment,
                metadata: body.metadata || {},
                connectionConfig: body.connection_config || {},
                webhookUrlOverride,
                tags: mergedTags
            };
            const creation = await handleConnectionCreation(
                res,
                db.knex.transaction(async (trx) => {
                    const upserted = await connectionService.upsertUnauthConnection(trx, upsertParams);
                    await queueCreatedWebhook?.(trx, upserted);
                    return upserted;
                })
            );
            if (!creation) {
                return;
            }
            const [imported] = creation;

            if (imported) {
                updatedConnection = imported;
                connCreatedHook(updatedConnection);
            }
            break;
        }
        default:
            // Missing Bill, Signature, JWT, TwoStep, AppStore
            void logCtx.error('Unsupported auth type for connection API', { authMode: provider.auth_mode });
            await logCtx.failed();
            res.status(400).send({ error: { code: 'invalid_body', message: `Unsupported auth type ${provider.auth_mode}` } });
            return;
    }

    if (!updatedConnection) {
        void logCtx.error('Connection creation returned no result', { providerConfigKey: body.provider_config_key });
        await logCtx.failed();
        res.status(500).send({ error: { code: 'server_error', message: `Failed to create connection` } });
        return;
    }

    const customValidationResponse = await validateConnection({
        connection: updatedConnection.connection,
        config: integration,
        account,
        environment,
        logCtx
    });

    if (customValidationResponse.isErr()) {
        void logCtx.error('Connection failed custom validation', { error: customValidationResponse.error });

        const message = await handleValidateConnectionFailure({
            operation: updatedConnection.operation,
            connection: updatedConnection.connection,
            config: integration,
            account,
            environment,
            provider,
            error: customValidationResponse.error,
            logCtx
        });

        await logCtx.failed();

        res.status(400).send({
            error: {
                code: 'connection_validation_failed',
                message
            }
        });
        return;
    }

    noteConnectionUpsert(req, {
        operation: updatedConnection.operation as unknown as AuthOperationType,
        connectionId: updatedConnection.connection.connection_id,
        providerConfigKey: body.provider_config_key,
        account: { id: account.id, uuid: account.uuid },
        environment: { uuid: environment.uuid, name: environment.name },
        endUser: undefined
    });

    if (updatedConnection.operation === 'override') {
        await connectionRefreshSuccess({ connection: updatedConnection.connection, config: integration });
    }

    let endUser: EndUser | undefined;
    if (body.end_user) {
        await db.knex.transaction(async (trx) => {
            const endUserRes = await upsertEndUser(trx, {
                connection: updatedConnection.connection,
                account,
                environment,
                endUser: EndUserMapper.apiToEndUser(body.end_user!)
            });
            if (endUserRes.isErr()) {
                void logCtx.error('Failed to upsert end user', { error: endUserRes.error });
                await logCtx.failed();
                res.status(500).send({ error: { code: 'server_error', message: 'Failed to update end user' } });
                return;
            }

            endUser = endUserRes.value;

            if (updatedConnection.connection.end_user_id) {
                return;
            }

            await linkConnection(trx, { endUserId: endUserRes.value.id, connection: updatedConnection.connection });
        });
    }

    const connection = getEncryptionManager().decryptConnection(updatedConnection.connection);

    await logCtx.enrichOperation({
        connectionId: updatedConnection.connection.id,
        connectionName: updatedConnection.connection.connection_id
    });
    void logCtx.info('Connection creation was successful');
    await logCtx.success();

    res.status(201).send(
        connectionFullToPublicApi({
            data: connection,
            credentials: connection.credentials,
            provider: providerName,
            activeLog: [],
            endUser: endUser ? EndUserMapper.to(endUser) : null,
            includeCredentials: true
        })
    );
});
