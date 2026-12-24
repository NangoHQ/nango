import tracer from 'dd-trace';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import {
    configService,
    connectionService,
    customerKeyService,
    errorNotificationService,
    externalWebhookService,
    getProvider,
    getProxyConfiguration,
    getServerOutboundUrlPolicy,
    makeDataTransferEvent,
    NangoError,
    ProxyRequest,
    pubsub,
    syncManager
} from '@nangohq/shared';
import { Err, isHosted, Ok, report } from '@nangohq/utils';
import { buildAuthBody, getAuthDeliveryTargets, sendAuth as sendAuthWebhook, webhookDeliveriesService } from '@nangohq/webhooks';

import { envs } from '../env.js';
import * as agentGettingStartedService from '../services/agentGettingStarted.service.js';
import { slackService } from '../services/slack.js';
import { getOrchestrator } from '../utils/utils.js';
import executeVerificationScript from './connection/credentials-verification-script.js';
import { postConnectionCreation } from './connection/on/post-connection-creation.js';
import postConnection from './connection/post-connection.js';

import type { Knex } from '@nangohq/database';
import type { LogContext, LogContextGetter, LogContextStateless } from '@nangohq/logs';
import type { Config } from '@nangohq/shared';
import type {
    ApiKeyCredentials,
    ApplicationConstructedProxyConfiguration,
    BasicApiCredentials,
    ConnectionConfig,
    ConnectionUpsertResponse,
    DBConnection,
    DBConnectionDecrypted,
    DBEnvironment,
    DBTeam,
    EnvironmentWithoutSecrets,
    InstallPluginCredentials,
    IntegrationConfig,
    InternalProxyConfiguration,
    JwtCredentials,
    NangoAuthWebhookBodyBase,
    Provider,
    RecentlyCreatedConnection,
    RecentlyFailedConnection,
    SignatureCredentials,
    TbaCredentials,
    WebhookDeliveryEventType
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { Span } from 'dd-trace';

const orchestrator = getOrchestrator();

export async function testConnectionCredentials({
    config,
    connectionConfig,
    connectionId,
    credentials,
    provider,
    logCtx
}: {
    config: Config;
    connectionConfig: ConnectionConfig;
    connectionId: string;
    credentials: ApiKeyCredentials | BasicApiCredentials | TbaCredentials | JwtCredentials | SignatureCredentials | InstallPluginCredentials;
    provider: Provider;
    logCtx: LogContextStateless;
}): Promise<Result<{ tested: boolean }, NangoError>> {
    try {
        if (provider.credentials_verification_script) {
            void logCtx.info('Running automatic credentials verification via verification script');
            await executeVerificationScript(config, credentials, connectionId, connectionConfig, logCtx.accountId);
            return Ok({ tested: true });
        }

        if (provider.proxy?.verification) {
            const result = await credentialsTest({
                config,
                provider,
                credentials,
                connectionId,
                connectionConfig,
                logCtx
            });
            return result;
        }
        return Ok({ tested: false });
    } catch (err) {
        void logCtx.error('Connection test verification failed');

        return Err(new NangoError('connection_test_failed', { err }));
    }
}

export const connectionCreated = async (
    createdConnectionPayload: RecentlyCreatedConnection,
    account: DBTeam,
    providerConfig: IntegrationConfig,
    logContextGetter: LogContextGetter,
    {
        initiateSync = true,
        runPostConnectionScript = true,
        webhookQueued = false
    }: {
        initiateSync?: boolean;
        runPostConnectionScript?: boolean;
        /** The webhook of a creation was written with the connection. It is released from here, not sent. */
        webhookQueued?: boolean;
    } = {}
): Promise<void> => {
    const { connection, environment, auth_mode, endUser, operation } = createdConnectionPayload;

    void agentGettingStartedService.recordConnectionCreated({ accountId: account.id, tags: connection.tags });

    try {
        await errorNotificationService.auth.clear({ connection_id: connection.id });
    } catch (err) {
        report(new Error('connection_created_clear_auth_error_failed', { cause: err }), { id: connection.id });
    }

    if (runPostConnectionScript) {
        await postConnection(createdConnectionPayload, providerConfig.provider, logContextGetter);
        await postConnectionCreation(createdConnectionPayload, providerConfig.provider, logContextGetter);
    }

    if (initiateSync && !isHosted) {
        await syncManager.createSyncForConnection({ connectionId: connection.id, syncVariant: 'base', logContextGetter, orchestrator });

        const result = await connectionService.ensureFunctionInstances({ connection, orchestrator });
        if (result.isErr()) {
            report(new Error('connection_scheduled_functions_initialization_failed', { cause: result.error }), { id: connection.id });
        }
    }

    const queued = webhookQueued && operation === 'creation';
    if (queued) {
        const released = await webhookDeliveriesService.releasePending(db.knex, { environmentId: environment.id, connectionId: connection.id });
        if (released.isErr()) {
            report(new Error('connection_created_webhook_release_failed', { cause: released.error }), { id: connection.id });
        }
    }

    const webhookSettings = queued ? null : await externalWebhookService.get(environment.id);

    if (webhookSettings) {
        const webhookSigningKey = await customerKeyService.getWebhookSigningKeyForEnv(db.knex, environment.id);
        if (webhookSigningKey.isErr()) {
            throw webhookSigningKey.error;
        }

        void sendAuthWebhook({
            connection,
            environment,
            secret: webhookSigningKey.value,
            webhookSettings,
            auth_mode,
            endUser,
            success: true,
            operation,
            providerConfig,
            account
        });
    }

    void pubsub.publisher.publish({
        subject: 'usage',
        type: 'usage.connections',
        payload: {
            value: 1,
            properties: {
                accountId: account.id,
                environmentId: connection.environment_id,
                environmentName: environment.name,
                integrationId: providerConfig.unique_key,
                connectionId: connection.connection_id
            }
        }
    });
};

export const connectionCreationFailed = async (
    failedConnectionPayload: RecentlyFailedConnection,
    account: DBTeam,
    providerConfig?: IntegrationConfig
): Promise<void> => {
    const { connection, environment, auth_mode, error } = failedConnectionPayload;

    if (error) {
        const webhookSettings = await externalWebhookService.get(environment.id);

        if (webhookSettings) {
            const webhookSigningKey = await customerKeyService.getWebhookSigningKeyForEnv(db.knex, environment.id);
            if (webhookSigningKey.isErr()) {
                throw webhookSigningKey.error;
            }

            void sendAuthWebhook({
                connection,
                environment,
                secret: webhookSigningKey.value,
                webhookSettings,
                auth_mode,
                success: false,
                error,
                operation: 'creation',
                providerConfig,
                account
            });
        }
    }
};

/**
 * Returns what writes the "connection created" webhook, to be called in the transaction that upserts the connection,
 * or nothing when at-least-once webhooks are off for the account. It writes nothing when the connection already existed.
 * The delivery is offloaded to a worker.
 */
export const prepareConnectionCreatedWebhook = async ({
    account,
    environment,
    providerConfig,
    auth_mode,
    endUser
}: Pick<RecentlyCreatedConnection, 'environment' | 'auth_mode' | 'endUser'> & {
    account: DBTeam;
    providerConfig: IntegrationConfig;
}): Promise<((trx: Knex, upserted: (ConnectionUpsertResponse | undefined)[]) => Promise<void>) | undefined> => {
    if (!(await getFlags().isAtLeastOnceWebhooksEnabled(account.uuid))) {
        return;
    }

    // Read before the transaction to keep it short. A change of the settings made in between is not seen.
    const webhookSettings = await externalWebhookService.get(environment.id);

    return async (trx, [upserted]) => {
        if (!webhookSettings || upserted?.operation !== 'creation') {
            return;
        }
        const { connection } = upserted;

        const targets = getAuthDeliveryTargets({ webhookSettings, webhookUrlOverride: connection.webhook_url_override, operation: 'creation' });
        if (targets.length === 0) {
            return;
        }

        await queueAuthWebhook(trx, {
            eventType: 'connection.created',
            account,
            environment,
            connection,
            providerConfig,
            targets,
            body: buildAuthBody({ connection, environment, auth_mode, operation: 'creation', endUser, providerConfig }),
            occurredAt: connection.created_at,
            state: 'pending'
        });
    };
};

/**
 * Returns what writes the "connection deleted" webhook, to be called in the transaction that deletes the connection,
 * or nothing when the environment does not send it. The delivery is offloaded to a worker.
 */
export const prepareConnectionDeletedWebhook = async ({
    connection,
    environment,
    account
}: {
    connection: DBConnectionDecrypted;
    environment: DBEnvironment;
    account: DBTeam;
}): Promise<((trx: Knex, props: { deletedAt: Date }) => Promise<void>) | undefined> => {
    // Read before the transaction to keep it short. A change of the settings made in between is not seen.
    const webhookSettings = await externalWebhookService.get(environment.id);
    if (!webhookSettings) {
        return;
    }

    const targets = getAuthDeliveryTargets({ webhookSettings, webhookUrlOverride: connection.webhook_url_override, operation: 'deletion' });
    if (targets.length === 0) {
        return;
    }

    const providerConfig = (await configService.getProviderConfig(connection.provider_config_key, environment.id, db.knex)) ?? undefined;
    const provider = providerConfig && getProvider(providerConfig.provider);
    const body = buildAuthBody({ connection, environment, auth_mode: provider?.auth_mode ?? 'unknown', operation: 'deletion', providerConfig });

    return async (trx, { deletedAt }) => {
        await queueAuthWebhook(trx, {
            eventType: 'connection.deleted',
            account,
            environment,
            connection,
            providerConfig,
            targets,
            body,
            occurredAt: deletedAt,
            state: 'waiting'
        });
    };
};

async function queueAuthWebhook(
    trx: Knex,
    {
        eventType,
        account,
        environment,
        connection,
        providerConfig,
        targets,
        body,
        occurredAt,
        state
    }: {
        eventType: WebhookDeliveryEventType;
        account: DBTeam;
        environment: DBEnvironment;
        connection: Pick<DBConnection, 'id' | 'connection_id'>;
        providerConfig: IntegrationConfig | undefined;
        targets: string[];
        body: NangoAuthWebhookBodyBase;
        occurredAt: Date;
        state: 'pending' | 'waiting';
    }
): Promise<void> {
    const created = await webhookDeliveriesService.create(trx, {
        eventType,
        accountId: account.id,
        environmentId: environment.id,
        targets,
        payload: { ...body, success: true, occurredAt: occurredAt.toISOString() },
        state,
        eventContext: {
            connection: { id: connection.id, name: connection.connection_id },
            ...(providerConfig?.id && { integration: { id: providerConfig.id, name: providerConfig.unique_key, provider: providerConfig.provider } })
        }
    });
    if (created.isErr()) {
        throw created.error;
    }
}

export const connectionDeleted = async ({
    connection,
    environment,
    account,
    providerConfigKey
}: {
    connection: Pick<DBConnectionDecrypted, 'id' | 'connection_id' | 'provider_config_key' | 'environment_id'>;
    environment: DBEnvironment;
    account: DBTeam;
    providerConfigKey: string;
}): Promise<void> => {
    try {
        const providerConfig = (await configService.getProviderConfig(providerConfigKey, environment.id)) ?? undefined;
        let provider: Provider | undefined;
        if (providerConfig?.provider) {
            provider = getProvider(providerConfig.provider) ?? undefined;
        }

        const webhookSettings = await externalWebhookService.get(environment.id);
        if (!webhookSettings) {
            return;
        }

        const webhookSigningKey = await customerKeyService.getWebhookSigningKeyForEnv(db.knex, environment.id);
        if (webhookSigningKey.isErr()) {
            throw webhookSigningKey.error;
        }

        void sendAuthWebhook({
            connection,
            environment,
            secret: webhookSigningKey.value,
            webhookSettings,
            auth_mode: provider?.auth_mode ?? 'unknown',
            operation: 'deletion',
            success: true,
            providerConfig,
            account
        });
    } catch (err) {
        report(new Error('connection_deletion_webhook_failed', { cause: err }), { id: connection.id });
    }
};

export const reconnectionFailed = async ({
    account,
    connection,
    logCtx,
    authError,
    environment,
    provider,
    config
}: {
    account: DBTeam;
    connection: DBConnection;
    environment: DBEnvironment;
    provider: Provider;
    config: IntegrationConfig;
    authError: { type: string; description: string };
    logCtx: LogContext;
}): Promise<void> => {
    await connectionRefreshFailed({
        account,
        connection,
        logCtx,
        authError,
        environment,
        provider,
        config,
        action: 'override'
    });
};

export const connectionRefreshSuccess = async ({
    connection,
    config,
    account,
    environment,
    provider
}: {
    connection: Pick<DBConnectionDecrypted, 'id' | 'connection_id' | 'provider_config_key' | 'environment_id'>;
    config: IntegrationConfig;
    account?: DBTeam;
    environment?: EnvironmentWithoutSecrets;
    provider?: Provider;
}): Promise<void> => {
    let clearedActiveAuthError = false;
    try {
        const deletedCount = await errorNotificationService.auth.clear({
            connection_id: connection.id
        });
        clearedActiveAuthError = deletedCount > 0;
    } catch (err) {
        report(new Error('refresh_success_hook_failed', { cause: err }), { id: connection.id });
    }

    try {
        await slackService.removeFailingConnection({
            connection,
            name: connection.connection_id,
            type: 'auth',
            originalActivityLogId: null,
            provider: config.provider
        });
    } catch (err) {
        report(new Error('refresh_success_hook_failed', { cause: err }), { id: connection.id });
    }

    if (clearedActiveAuthError && account && environment && provider) {
        try {
            const webhookSettings = await externalWebhookService.get(environment.id);

            if (webhookSettings) {
                const webhookSigningKey = await customerKeyService.getWebhookSigningKeyForEnv(db.knex, environment.id);
                if (webhookSigningKey.isErr()) {
                    throw webhookSigningKey.error;
                }

                void sendAuthWebhook({
                    connection,
                    environment,
                    secret: webhookSigningKey.value,
                    webhookSettings,
                    auth_mode: provider.auth_mode,
                    operation: 'refresh',
                    success: true,
                    providerConfig: config,
                    account
                });
            }
        } catch (err) {
            report(new Error('refresh_recovery_webhook_failed', { cause: err }), { id: connection.id });
        }
    }
};

export const connectionRefreshFailed = async ({
    account,
    connection,
    logCtx,
    authError,
    environment,
    provider,
    config,
    action
}: {
    account: DBTeam;
    connection: DBConnection | DBConnectionDecrypted;
    environment: EnvironmentWithoutSecrets;
    provider: Provider;
    config: IntegrationConfig;
    authError: { type: string; description: string };
    logCtx: LogContext;
    action: 'token_refresh' | 'connection_test' | 'override';
}): Promise<void> => {
    const errorMessage = action === 'override' ? 'connection_override_hook_failed' : 'refresh_failed_hook_failed';
    const operation = action === 'override' ? 'override' : 'refresh';

    try {
        await errorNotificationService.auth.create({
            type: 'auth',
            action,
            connection_id: connection.id,
            log_id: logCtx.id,
            active: true
        });
    } catch (err) {
        report(new Error(errorMessage, { cause: err }), { id: connection.id });
    }

    const webhookSettings = await externalWebhookService.get(environment.id);

    if (webhookSettings) {
        const webhookSigningKey = await customerKeyService.getWebhookSigningKeyForEnv(db.knex, environment.id);
        if (webhookSigningKey.isErr()) {
            throw webhookSigningKey.error;
        }

        void sendAuthWebhook({
            connection,
            environment,
            secret: webhookSigningKey.value,
            webhookSettings,
            auth_mode: provider.auth_mode,
            operation,
            error: authError,
            success: false,
            providerConfig: config,
            account
        });
    }

    try {
        await slackService.reportFailure({
            account,
            environment,
            connection,
            name: connection.connection_id,
            type: 'auth',
            originalActivityLogId: logCtx.id,
            provider: config.provider
        });
    } catch (err) {
        report(new Error(errorMessage, { cause: err }), { id: connection.id });
    }
};

export async function credentialsTest({
    config,
    provider,
    credentials,
    connectionId,
    connectionConfig,
    logCtx
}: {
    config: Config;
    provider: Provider;
    credentials: ApiKeyCredentials | BasicApiCredentials | TbaCredentials | JwtCredentials | SignatureCredentials | InstallPluginCredentials;
    connectionId: string;
    connectionConfig: ConnectionConfig;
    logCtx: LogContextStateless;
}): Promise<Result<{ tested: boolean }, NangoError>> {
    const providerVerification = provider?.proxy?.verification;

    if (!providerVerification?.endpoints?.length) {
        return Ok({ tested: false });
    }

    const active = tracer.scope().active();
    const span = tracer.startSpan('nango.server.hooks.credentialsTest', {
        childOf: active as Span,
        tags: {
            provider: provider,
            providerConfigKey: config.unique_key,
            connectionId: connectionId
        }
    });

    const { method, base_url_override: baseUrlOverride, headers, endpoints, data } = providerVerification;

    const connection: DBConnectionDecrypted = {
        id: -1,
        end_user_id: null,
        provider_config_key: config.unique_key,
        connection_id: connectionId,
        credentials,
        connection_config: connectionConfig,
        webhook_url_override: null,
        environment_id: config.environment_id,
        created_at: new Date(),
        updated_at: new Date(),
        config_id: -1,
        credentials_iv: null,
        credentials_tag: null,
        deleted: false,
        deleted_at: null,
        last_fetched_at: null,
        metadata: null,
        credentials_expires_at: null,
        last_refresh_failure: null,
        last_refresh_success: null,
        refresh_attempts: null,
        refresh_exhausted: false,
        tags: {}
    };

    void logCtx.info(`Running automatic credentials verification`);

    const internalConfig: InternalProxyConfiguration = {
        providerName: config.provider
    };

    for (const endpoint of endpoints) {
        const configBody: ApplicationConstructedProxyConfiguration = {
            endpoint,
            method: method ?? 'GET',
            provider,
            providerName: config.provider,
            providerConfigKey: config.unique_key,
            decompress: false
        };

        if (headers) {
            configBody.headers = headers;
        }

        if (baseUrlOverride) {
            configBody.baseUrlOverride = baseUrlOverride;
        }

        if (data) {
            configBody.data = data;
        }

        try {
            const proxyConfig = getProxyConfiguration({ externalConfig: configBody, internalConfig }).unwrap();
            const proxy = new ProxyRequest({
                logger: (msg) => {
                    void logCtx.log(msg);
                },
                proxyConfig,
                outboundPolicy: getServerOutboundUrlPolicy(),
                maxWaitMs: envs.NANGO_PROXY_MAX_RETRY_WAIT_MS,
                getConnection: () => {
                    return connection;
                },
                getIntegrationConfig: () => ({
                    oauth_client_id: config.oauth_client_id,
                    oauth_client_secret: config.oauth_client_secret
                }),
                onBytes: (meteredBytes) => {
                    void pubsub.publisher.publish(
                        makeDataTransferEvent({
                            pkg: 'server',
                            callsite: 'credential_test_hook',
                            accountId: logCtx.accountId,
                            connectionId,
                            integrationId: config.unique_key,
                            environmentId: config.environment_id,
                            meteredBytes
                        })
                    );
                }
            });

            const response = (await proxy.request()).unwrap();

            if (response.status && response.status >= 200 && response.status < 300) {
                return Ok({ tested: true });
            }
        } catch {
            // Already covered
        }
    }

    const error = new NangoError('connection_test_failed');
    span.setTag('error', error);
    span.finish();
    return Err(error);
}
