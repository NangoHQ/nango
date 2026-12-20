import tracer from 'dd-trace';

import db from '@nangohq/database';
import { getFormattedOperation, logContextGetter, OtlpSpan } from '@nangohq/logs';
import {
    accountService,
    configService,
    connectionService,
    customerKeyService,
    environmentService,
    errorManager,
    ErrorSourceEnum,
    externalWebhookService,
    getApiUrl,
    getEndUserByConnectionId,
    LogActionEnum,
    NangoError,
    resolveLegacyAction,
    secretService
} from '@nangohq/shared';
import { Err, Ok, tagTraceUser } from '@nangohq/utils';
import { sendAsyncActionWebhook } from '@nangohq/webhooks';

import { bigQueryClient, slackService } from '../clients.js';
import { envs } from '../env.js';
import { capping } from '../utils/capping.js';
import { getRunnerFlags } from '../utils/flags.js';
import { pubsub } from '../utils/pubsub.js';
import { startScript } from './operations/start.js';
import { setTaskFailed, setTaskSuccess } from './operations/state.js';
import { toRunnableSyncConfig } from './runnableSyncConfig.js';

import type { LogContext } from '@nangohq/logs';
import type { OrchestratorTask, TaskAction } from '@nangohq/nango-orchestrator';
import type { Config } from '@nangohq/shared';
import type {
    CheckpointRange,
    ConnectionJobs,
    DBEnvironment,
    DBSyncConfig,
    DBTeam,
    FunctionRuntime,
    NangoProps,
    RoutingContext,
    SdkLogger,
    TelemetryBag
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { JsonValue } from 'type-fest';

export async function startAction(task: TaskAction): Promise<Result<void>> {
    let account: DBTeam | undefined;
    let environment: DBEnvironment | undefined;
    let providerConfig: Config | undefined | null;
    let syncConfig: DBSyncConfig | null = null;
    let endUser: NangoProps['endUser'] | null = null;

    try {
        const accountContext = await tracer.trace('action.prepare.accountContext', async () =>
            accountService.getAccountContext({ environmentId: task.connection.environment_id })
        );
        if (!accountContext) {
            throw new Error(`Account and environment not found`);
        }
        if (accountContext.account.suspended_at) {
            await logContextGetter.get({ id: task.activityLogId, accountId: accountContext.account.id }).failed();
            return Err(new Error('Account is suspended'));
        }
        account = accountContext.account;
        environment = accountContext.environment;
        const plan = accountContext.plan;
        tagTraceUser({ ...accountContext });

        providerConfig = await tracer.trace('action.prepare.providerConfig', async () =>
            configService.getProviderConfig(task.connection.provider_config_key, task.connection.environment_id)
        );
        if (!providerConfig) {
            throw new Error(`Provider config not found for connection: ${task.connection.connection_id}`);
        }

        const integration = providerConfig;
        const resolved = await tracer.trace('action.prepare.syncConfig', async () =>
            resolveLegacyAction({
                accountUuid: accountContext.account.uuid,
                environmentId: integration.environment_id,
                integration: integration,
                name: task.actionName
            })
        );
        if (resolved.kind === 'missing') {
            throw new Error(`Action not found: ${task.id}`);
        }
        if (resolved.kind === 'catalog') {
            if (!integration.id) {
                throw new Error(`Provider config not found for connection: ${task.connection.connection_id}`);
            }
            syncConfig = toRunnableSyncConfig(resolved.tool, { environmentId: integration.environment_id, configId: integration.id });
        } else {
            syncConfig = resolved.config;
        }
        if (!syncConfig.enabled) {
            throw new Error(`Action is disabled: ${task.id}`);
        }

        const getEndUser = await tracer.trace('action.prepare.endUser', async () => getEndUserByConnectionId(db.knex, { connectionId: task.connection.id }));
        if (getEndUser.isOk()) {
            endUser = { id: getEndUser.value.id, endUserId: getEndUser.value.endUserId, orgId: getEndUser.value.organization?.organizationId || null };
        }

        const now = new Date();
        const logCtx = getLogCtx({
            team: account,
            activityLogId: task.activityLogId,
            environmentId: task.connection.environment_id,
            environmentName: environment.name,
            syncConfig: syncConfig,
            providerConfigKey: task.connection.provider_config_key,
            provider: providerConfig.provider,
            nangoConnectionId: task.connection.id,
            connectionId: task.connection.connection_id,
            startedAt: now
        });

        // capping
        const cappingStatus = await tracer.trace('action.prepare.cappingExecutions', async () =>
            capping.getStatus(plan, 'function_executions', 'function_compute_gbms', 'function_duration_seconds', 'data_transfer')
        );
        if (cappingStatus.isCapped) {
            const message = cappingStatus.message || 'Your plan limits have been reached. Please upgrade your plan.';
            void logCtx.error(message, { cappingStatus });
            throw new Error(message);
        }
        // Function logs capping is just informational - it does not block syncs from running
        // nango.log() will still work, but logs won't be persisted
        const cappingFunctionLogsStatus = await tracer.trace('action.prepare.cappingLogs', async () => capping.getStatus(plan, 'function_logs'));
        if (cappingFunctionLogsStatus.isCapped) {
            const message = cappingFunctionLogsStatus.message || 'Function logs limit has been reached. Function logs will not be saved.';
            void logCtx.warn(message, { cappingFunctionLogsStatus });
        }

        void logCtx.info(`Starting action '${task.actionName}'${formatAttempts(task)}`, {
            input: envs.NANGO_LOG_FUNCTION_INPUT ? task.input : 'REDACTED',
            action: task.actionName,
            connection: task.connection.connection_id,
            integration: task.connection.provider_config_key
        });

        let sdkLogger: SdkLogger;
        if (cappingFunctionLogsStatus.isCapped) {
            sdkLogger = { level: 'off' };
        } else {
            sdkLogger = await tracer.trace('action.prepare.sdkLogger', async () => environmentService.getSdkLogger(accountContext.environment.id));
        }

        const defaultSecret = await tracer.trace('action.prepare.defaultSecret', async () =>
            secretService.getDefaultSecretForEnv(db.readOnly, accountContext.environment)
        );
        if (defaultSecret.isErr()) {
            return Err(defaultSecret.error);
        }

        const nangoProps: NangoProps = {
            scriptType: 'action',
            host: getApiUrl(),
            team: {
                id: account.id,
                name: account.name
            },
            connectionId: task.connection.connection_id,
            environmentId: task.connection.environment_id,
            environmentName: environment.name,
            providerConfigKey: task.connection.provider_config_key,
            provider: providerConfig.provider,
            activityLogId: task.activityLogId,
            secretKey: defaultSecret.value.secret,
            nangoConnectionId: task.connection.id,
            attributes: syncConfig.attributes,
            syncConfig: syncConfig,
            debug: false,
            logger: sdkLogger,
            runnerFlags: getRunnerFlags(plan),
            startedAt: now,
            endUser,
            heartbeatTimeoutSecs: task.heartbeatTimeoutSecs,
            integrationConfig: {
                oauth_client_id: providerConfig.oauth_client_id,
                oauth_client_secret: providerConfig.oauth_client_secret,
                custom: providerConfig.custom
            }
        };

        const routingContext: RoutingContext = {
            plan: plan,
            features: syncConfig.features
        };

        const res = await startScript({
            taskId: task.id,
            nangoProps,
            routingContext,
            logCtx: logCtx,
            arg: task.input
        });

        if (res.isErr()) {
            throw res.error;
        }

        return Ok(undefined);
    } catch (err) {
        const error = new NangoError('action_script_failure', { error: err instanceof Error ? err.message : err });
        onFailure({
            connection: {
                id: task.connection.id,
                connection_id: task.connection.connection_id,
                environment_id: task.connection.environment_id,
                provider_config_key: task.connection.provider_config_key
            },
            syncName: task.actionName,
            provider: providerConfig?.provider || 'unknown',
            providerConfigKey: task.connection.provider_config_key,
            activityLogId: task.activityLogId,
            runTime: 0,
            error,
            syncConfig,
            team: account,
            environment: environment,
            endUser
        });
        return Err(error);
    }
}
export async function handleActionSuccess({
    taskId,
    nangoProps,
    output,
    telemetryBag,
    functionRuntime,
    checkpoints
}: {
    taskId: string;
    nangoProps: NangoProps;
    output: JsonValue;
    telemetryBag: TelemetryBag;
    functionRuntime: FunctionRuntime;
    checkpoints: CheckpointRange;
}): Promise<void> {
    const logCtx = getLogCtx(nangoProps);
    const { environment, account } = (await accountService.getAccountContext({ environmentId: nangoProps.environmentId })) || {
        environment: undefined,
        account: undefined
    };

    const task = await setTaskSuccess({ taskId, output });
    if (task.isErr()) {
        onFailure({
            connection: {
                id: nangoProps.nangoConnectionId,
                connection_id: nangoProps.connectionId,
                environment_id: nangoProps.environmentId,
                provider_config_key: nangoProps.providerConfigKey
            },
            syncName: nangoProps.syncConfig.sync_name,
            provider: nangoProps.provider,
            providerConfigKey: nangoProps.providerConfigKey,
            activityLogId: nangoProps.activityLogId,
            runTime: (new Date().getTime() - nangoProps.startedAt.getTime()) / 1000,
            error: new NangoError('action_script_failure', { error: task.error }),
            team: account,
            environment: environment,
            syncConfig: nangoProps.syncConfig,
            endUser: nangoProps.endUser,
            telemetryBag,
            functionRuntime
        });
        return;
    }
    void logCtx.info(`The action was successfully run${formatAttempts(task)}`, {
        action: nangoProps.syncConfig.sync_name,
        connection: nangoProps.connectionId,
        integration: nangoProps.providerConfigKey,
        meta: { checkpoints }
    });
    void logCtx.enrichOperation({ meta: { checkpoints } });
    void logCtx.success();

    const connection: ConnectionJobs = {
        id: nangoProps.nangoConnectionId,
        connection_id: nangoProps.connectionId,
        environment_id: nangoProps.environmentId,
        provider_config_key: nangoProps.providerConfigKey
    };
    void slackService.removeFailingConnection({
        connection,
        name: nangoProps.syncConfig.sync_name,
        type: 'action',
        originalActivityLogId: nangoProps.activityLogId as unknown as string,
        provider: nangoProps.provider
    });

    await sendWebhookIfNeeded({
        environment,
        connectionId: nangoProps.connectionId,
        providerConfigKey: nangoProps.providerConfigKey,
        task: task.value,
        logCtx
    });

    void bigQueryClient.insert({
        executionType: 'action',
        connectionId: nangoProps.connectionId,
        internalConnectionId: nangoProps.nangoConnectionId,
        accountId: nangoProps.team?.id,
        accountName: nangoProps.team?.name || 'unknown',
        scriptName: nangoProps.syncConfig.sync_name,
        scriptType: nangoProps.syncConfig.type,
        environmentId: nangoProps.environmentId,
        environmentName: nangoProps.environmentName || 'unknown',
        provider: nangoProps.provider,
        providerConfigKey: nangoProps.providerConfigKey,
        status: 'success',
        syncId: null as unknown as string,
        syncVariant: null as unknown as string,
        scriptVersion: nangoProps.syncConfig.version,
        content: `The action "${nangoProps.syncConfig.sync_name}" has been completed successfully.`,
        runTimeInSeconds: (new Date().getTime() - nangoProps.startedAt.getTime()) / 1000,
        createdAt: Date.now(),
        internalIntegrationId: nangoProps.syncConfig.nango_config_id,
        endUser: nangoProps.endUser,
        source: nangoProps.syncConfig.source
    });

    void pubsub.publisher.publish({
        subject: 'usage',
        type: 'usage.function_executions',
        payload: {
            value: 1,
            properties: {
                accountId: nangoProps.team.id,
                environmentId: nangoProps.environmentId,
                environmentName: nangoProps.environmentName,
                integrationId: nangoProps.providerConfigKey,
                connectionId: connection.connection_id,
                type: 'action',
                functionName: nangoProps.syncConfig.sync_name,
                success: true,
                telemetryBag,
                runtime: functionRuntime
            }
        }
    });
}

export async function handleActionError({
    taskId,
    nangoProps,
    error,
    telemetryBag,
    functionRuntime,
    checkpoints
}: {
    taskId: string;
    nangoProps: NangoProps;
    error: NangoError;
    telemetryBag: TelemetryBag;
    functionRuntime: FunctionRuntime;
    checkpoints: CheckpointRange;
}): Promise<void> {
    const accountAndEnv = await accountService.getAccountContext({ environmentId: nangoProps.environmentId });
    if (!accountAndEnv) {
        throw new Error(`Account and environment not found`);
    }
    const { account, environment } = accountAndEnv;

    const task = await setTaskFailed({ taskId, error });
    if (task.isErr()) {
        onFailure({
            connection: {
                id: nangoProps.nangoConnectionId,
                connection_id: nangoProps.connectionId,
                environment_id: nangoProps.environmentId,
                provider_config_key: nangoProps.providerConfigKey
            },
            syncName: nangoProps.syncConfig.sync_name,
            provider: nangoProps.provider,
            providerConfigKey: nangoProps.providerConfigKey,
            activityLogId: nangoProps.activityLogId,
            runTime: (new Date().getTime() - nangoProps.startedAt.getTime()) / 1000,
            error: new NangoError('action_script_failure', { error: task.error }),
            team: account,
            environment: environment,
            syncConfig: nangoProps.syncConfig,
            endUser: nangoProps.endUser,
            telemetryBag,
            functionRuntime
        });
        return;
    }

    const logCtx = getLogCtx(nangoProps);

    void logCtx?.error(`Action '${nangoProps.syncConfig.sync_name}' failed${formatAttempts(task)}`, {
        error,
        action: nangoProps.syncConfig.sync_name,
        connection: nangoProps.connectionId,
        integration: nangoProps.providerConfigKey,
        meta: { checkpoints }
    });
    void logCtx?.enrichOperation({ meta: { checkpoints } });

    if (task.value.attempt === task.value.attemptMax) {
        void logCtx.failed();
        await sendWebhookIfNeeded({
            environment,
            connectionId: nangoProps.connectionId,
            providerConfigKey: nangoProps.providerConfigKey,
            task: task.value,
            logCtx
        });
    }

    onFailure({
        connection: {
            id: nangoProps.nangoConnectionId,
            connection_id: nangoProps.connectionId,
            environment_id: nangoProps.environmentId,
            provider_config_key: nangoProps.providerConfigKey
        },
        syncName: nangoProps.syncConfig.sync_name,
        provider: nangoProps.provider,
        providerConfigKey: nangoProps.providerConfigKey,
        activityLogId: nangoProps.activityLogId,
        runTime: (new Date().getTime() - nangoProps.startedAt.getTime()) / 1000,
        error,
        team: account,
        environment: environment,
        syncConfig: nangoProps.syncConfig,
        endUser: nangoProps.endUser,
        telemetryBag,
        functionRuntime
    });
}

function onFailure({
    team,
    environment,
    connection,
    syncName,
    provider,
    providerConfigKey,
    activityLogId,
    syncConfig,
    runTime,
    error,
    endUser,
    telemetryBag,
    functionRuntime
}: {
    team?: DBTeam | undefined;
    environment?: DBEnvironment | undefined;
    connection: ConnectionJobs;
    syncName: string;
    provider: string;
    providerConfigKey: string;
    activityLogId: string;
    syncConfig: DBSyncConfig | null;
    runTime: number;
    error: NangoError;
    endUser: NangoProps['endUser'];
    telemetryBag?: TelemetryBag | undefined;
    functionRuntime?: FunctionRuntime | undefined;
}): void {
    if (team && environment) {
        try {
            void slackService.reportFailure({
                account: team,
                environment,
                connection,
                name: syncName,
                type: 'action',
                originalActivityLogId: activityLogId,
                provider
            });
        } catch {
            errorManager.report('slack notification service reported a failure', {
                environmentId: connection.environment_id,
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.ACTION,
                metadata: {
                    syncName: syncName,
                    connectionDetails: connection,
                    syncType: 'action',
                    debug: false
                }
            });
        }
        void bigQueryClient.insert({
            executionType: 'action',
            connectionId: connection.connection_id,
            internalConnectionId: connection.id,
            accountId: team.id,
            accountName: team.name,
            scriptName: syncName,
            scriptType: 'action',
            environmentId: environment.id,
            environmentName: environment.name,
            provider,
            providerConfigKey: providerConfigKey,
            status: 'failed',
            syncId: null as unknown as string,
            syncVariant: null as unknown as string,
            scriptVersion: syncConfig?.version,
            content: error.message,
            runTimeInSeconds: runTime,
            createdAt: Date.now(),
            internalIntegrationId: syncConfig?.nango_config_id || null,
            endUser,
            source: syncConfig?.source
        });

        void pubsub.publisher.publish({
            subject: 'usage',
            type: 'usage.function_executions',
            payload: {
                value: 1,
                properties: {
                    accountId: team.id,
                    environmentId: environment.id,
                    environmentName: environment.name,
                    integrationId: providerConfigKey,
                    connectionId: connection.connection_id,
                    functionName: syncName,
                    type: 'action',
                    success: false,
                    telemetryBag,
                    runtime: functionRuntime
                }
            }
        });
    }
}

function formatAttempts(task: OrchestratorTask | Result<OrchestratorTask>): string {
    const t = 'id' in task ? task : task.isOk() ? task.value : null;
    if (!t) {
        return '';
    }
    return t.attemptMax > 1 ? ` (attempt ${t.attempt}/${t.attemptMax})` : '';
}

async function sendWebhookIfNeeded({
    environment,
    connectionId,
    providerConfigKey,
    task,
    logCtx
}: {
    environment: DBEnvironment | undefined;
    connectionId: string;
    providerConfigKey: string;
    task: OrchestratorTask;
    logCtx: LogContext;
}) {
    if (!task.isAction()) {
        return;
    }
    if (!environment || !task.retryKey || !task.async) {
        return;
    }
    const webhookSettings = await externalWebhookService.get(environment.id);
    if (webhookSettings) {
        const webhookSigningKey = await customerKeyService.getWebhookSigningKeyForEnv(db.knex, environment.id);
        if (webhookSigningKey.isErr()) {
            throw webhookSigningKey.error;
        }
        const outboundWebhookUrlOverride = await connectionService.getWebhookUrlOverride({
            connection_id: connectionId,
            provider_config_key: providerConfigKey,
            environment_id: environment.id
        });
        await sendAsyncActionWebhook({
            secret: webhookSigningKey.value,
            connectionId: connectionId,
            providerConfigKey: providerConfigKey,
            webhookUrlOverride: outboundWebhookUrlOverride,
            payload: {
                id: task.retryKey,
                statusUrl: `/action/${task.retryKey}`
            },
            webhookSettings,
            logCtx
        });
    }
}

function getLogCtx(
    opts: Pick<
        NangoProps,
        | 'team'
        | 'activityLogId'
        | 'environmentId'
        | 'environmentName'
        | 'syncConfig'
        | 'providerConfigKey'
        | 'provider'
        | 'nangoConnectionId'
        | 'connectionId'
        | 'startedAt'
    >
): LogContext {
    const logCtx = logContextGetter.get({ id: opts.activityLogId, accountId: opts.team.id });
    // Origin log context is created in server.
    // Attaching a span here so it is correctly ended when the logCtx operation ends and shows up in exported traces.
    logCtx.attachSpan(
        new OtlpSpan(
            getFormattedOperation(
                { operation: { type: 'action', action: 'run' } },
                {
                    account: opts.team,
                    environment: { id: opts.environmentId, name: opts.environmentName },
                    integration: { id: opts.syncConfig.nango_config_id, name: opts.providerConfigKey, provider: opts.provider },
                    connection: { id: opts.nangoConnectionId, name: opts.connectionId },
                    syncConfig: opts.syncConfig.id ? { id: opts.syncConfig.id, name: opts.syncConfig.sync_name } : { name: opts.syncConfig.sync_name }
                }
            ),
            opts.startedAt
        )
    );
    return logCtx;
}
