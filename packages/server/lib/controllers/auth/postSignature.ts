import * as z from 'zod';

import db from '@nangohq/database';
import { defaultOperationExpiration, endUserToMeta, logContextGetter } from '@nangohq/logs';
import {
    configService,
    ConnectionCreationCappedError,
    connectionService,
    errorManager,
    ErrorSourceEnum,
    getProvider,
    LogActionEnum,
    signatureClient,
    syncEndUserToConnection
} from '@nangohq/shared';
import { metrics, report, stringifyError, zodErrorToHTTP } from '@nangohq/utils';

import { connectionConfigParamsSchema, connectionCredential, connectionIdSchema, providerConfigKeySchema } from '../../helpers/validation.js';
import { handleValidateConnectionFailure, validateConnection } from '../../hooks/connection/on/validate-connection.js';
import {
    connectionCreated as connectionCreatedHook,
    connectionCreationFailed as connectionCreationFailedHook,
    prepareConnectionCreatedWebhook,
    testConnectionCredentials
} from '../../hooks/hooks.js';
import { asyncWrapperWithEnvironment } from '../../utils/asyncWrapper.js';
import { errorRestrictConnectionId, isIntegrationAllowed, resolveConnectionConfig, resolveOutboundWebhookUrlOverride } from '../../utils/auth.js';
import { hmacCheck } from '../../utils/hmac.js';

import type { LogContext } from '@nangohq/logs';
import type { Config as ProviderConfig } from '@nangohq/shared';
import type { Metadata, PostPublicSignatureAuthorization, ProviderSignature } from '@nangohq/types';
import type { NextFunction } from 'express';

const bodyValidation = z
    .object({
        username: z.string().min(1),
        password: z.string().min(1),
        type: z.string().min(1)
    })
    .strict();

const queryStringValidation = z
    .object({
        connection_id: connectionIdSchema.optional(),
        params: connectionConfigParamsSchema,
        user_scope: z.string().optional()
    })
    .and(connectionCredential);

const paramsValidation = z
    .object({
        providerConfigKey: providerConfigKeySchema
    })
    .strict();

export const postPublicSignatureAuthorization = asyncWrapperWithEnvironment<PostPublicSignatureAuthorization>(async (req, res, next: NextFunction) => {
    const val = bodyValidation.safeParse(req.body);
    if (!val.success) {
        res.status(400).send({
            error: { code: 'invalid_body', errors: zodErrorToHTTP(val.error) }
        });
        return;
    }

    const queryStringVal = queryStringValidation.safeParse(req.query);
    if (!queryStringVal.success) {
        res.status(400).send({
            error: { code: 'invalid_query_params', errors: zodErrorToHTTP(queryStringVal.error) }
        });
        return;
    }

    const paramsVal = paramsValidation.safeParse(req.params);
    if (!paramsVal.success) {
        res.status(400).send({
            error: { code: 'invalid_uri_params', errors: zodErrorToHTTP(paramsVal.error) }
        });
        return;
    }

    const { account, environment, connectSession } = res.locals;
    const { username, password }: PostPublicSignatureAuthorization['Body'] = val.data;
    const queryString: PostPublicSignatureAuthorization['Querystring'] = queryStringVal.data;
    const { providerConfigKey }: PostPublicSignatureAuthorization['Params'] = paramsVal.data;
    const connectionConfig = resolveConnectionConfig({ params: queryString.params, connectSession, providerConfigKey });
    let metadata: Metadata | undefined = {};
    const webhookUrlOverride = resolveOutboundWebhookUrlOverride({ connectSession });
    let connectionId = queryString.connection_id || connectionService.generateConnectionId();
    const hmac = 'hmac' in queryString ? queryString.hmac : undefined;
    const isConnectSession = res.locals['authType'] === 'connectSession';

    if (isConnectSession && queryString.connection_id) {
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
                          meta: { authType: 'signature', connectSession: endUserToMeta(res.locals.endUser) },
                          expiresAt: defaultOperationExpiration.auth()
                      },
                      { account, environment }
                  );

        if (!isConnectSession) {
            const checked = await hmacCheck({ environment, logCtx, providerConfigKey, connectionId, hmac, res });
            if (!checked) {
                return;
            }
        }

        config = await configService.getProviderConfig(providerConfigKey, environment.id);
        if (!config) {
            void logCtx.error('Unknown provider config');
            await logCtx.failed();
            res.status(404).send({ error: { code: 'unknown_provider_config' } });
            return;
        }

        const provider = getProvider(config.provider);
        if (!provider) {
            void logCtx.error('Unknown provider');
            await logCtx.failed();
            res.status(404).send({ error: { code: 'unknown_provider_template' } });
            return;
        }

        if (provider.auth_mode !== 'SIGNATURE') {
            void logCtx.error('Provider does not support SIGNATURE auth', { provider: config.provider });
            await logCtx.failed();
            res.status(400).send({ error: { code: 'invalid_auth_mode' } });
            return;
        }

        if (!(await isIntegrationAllowed({ config, res, logCtx }))) {
            return;
        }

        // Reconnect mechanism
        if (isConnectSession && connectSession.connectionId) {
            const connection = await connectionService.getConnectionById(connectSession.connectionId);
            if (!connection) {
                void logCtx.error('Invalid connection');
                await logCtx.failed();
                res.status(400).send({ error: { code: 'invalid_connection' } });
                return;
            }
            connectionId = connection?.connection_id;
            metadata = undefined;
        }

        await logCtx.enrichOperation({ integrationId: config.id!, integrationName: config.unique_key, providerName: config.provider });

        const credentialsRes = signatureClient.createCredentials({ provider: provider as ProviderSignature, username, password });
        if (credentialsRes.isErr()) {
            report(credentialsRes.error);
            void logCtx.error('Error during Signature credentials creation', { error: credentialsRes.error });
            await logCtx.failed();
            return;
        }

        const credentials = credentialsRes.value;

        const connectionResponse = await testConnectionCredentials({ config, connectionConfig, connectionId, credentials, provider, logCtx });
        if (connectionResponse.isErr()) {
            void logCtx.error('Provided credentials are invalid');
            await logCtx.failed();

            errorManager.errResFromNangoErr(res, connectionResponse.error);

            return;
        }

        const queueCreatedWebhook = await prepareConnectionCreatedWebhook({
            account,
            environment,
            providerConfig: config,
            auth_mode: 'SIGNATURE',
            endUser: res.locals.endUser
        });
        const upsertParams: Parameters<typeof connectionService.upsertAuthConnection>[1] = {
            connectionId,
            providerConfigKey,
            credentials,
            connectionConfig,
            webhookUrlOverride,
            metadata,
            config,
            environment,
            tags: connectSession?.tags
        };
        const [updatedConnection] = await db.knex.transaction(async (trx) => {
            const upserted = await connectionService.upsertAuthConnection(trx, upsertParams);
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

            res.status(400).send({
                error: {
                    code: 'connection_validation_failed',
                    message
                }
            });
            return;
        }

        if (isConnectSession) {
            await syncEndUserToConnection(db.knex, { connectSession, connection: updatedConnection.connection, account, environment });
        }

        await logCtx.enrichOperation({ connectionId: updatedConnection.connection.id, connectionName: updatedConnection.connection.connection_id });
        void logCtx.info('Signature connection creation was successful');
        await logCtx.success();

        req.audit = {
            ...req.audit,
            connectionUpsert: {
                operation: updatedConnection.operation,
                connectionId: updatedConnection.connection.connection_id,
                providerConfigKey: updatedConnection.connection.provider_config_key,
                account: { id: account.id, uuid: account.uuid },
                environment: { uuid: environment.uuid, name: environment.name },
                endUser: res.locals.endUser
            }
        };

        void connectionCreatedHook(
            {
                connection: updatedConnection.connection,
                environment,
                account,
                auth_mode: 'SIGNATURE',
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

        res.status(200).send({ connectionId, providerConfigKey });
    } catch (err) {
        const prettyError = stringifyError(err, { pretty: true });

        void connectionCreationFailedHook(
            {
                connection: { connection_id: connectionId, provider_config_key: providerConfigKey, webhook_url_override: webhookUrlOverride },
                environment,
                account,
                auth_mode: 'SIGNATURE',
                error: {
                    type: 'unknown',
                    description: `Error during Signature create: ${prettyError}`
                },
                operation: 'unknown'
            },
            account
        );
        if (logCtx) {
            void logCtx.error('Error during Signature credentials creation', { error: err });
            await logCtx.failed();
        }

        errorManager.report(err, {
            source: ErrorSourceEnum.PLATFORM,
            operation: LogActionEnum.AUTH,
            environmentId: environment.id,
            metadata: { providerConfigKey, connectionId }
        });

        metrics.increment(metrics.Types.AUTH_FAILURE, 1, {
            auth_mode: 'SIGNATURE',
            ...(config ? { provider: config.provider, providerConfigKey: config.unique_key } : {}),
            environmentId: environment.id
        });

        if (err instanceof ConnectionCreationCappedError) {
            res.status(err.status).send({ error: { code: 'resource_capped', message: err.message } });
            return;
        }
        next(err);
    }
});
