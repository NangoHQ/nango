import tracer from 'dd-trace';

import db from '@nangohq/database';
import { getFormattedOperation, logContextGetter, OtlpSpan } from '@nangohq/logs';
import { records } from '@nangohq/records';
import {
    accountService,
    configService,
    connectionService,
    createSyncJob,
    customerKeyService,
    environmentService,
    errorManager,
    errorNotificationService,
    ErrorSourceEnum,
    externalWebhookService,
    getApiUrl,
    getEndUserByConnectionId,
    getLastSyncDate,
    getById as getSyncById,
    getSyncConfigRaw,
    getSyncJobByRunId,
    LogActionEnum,
    NangoError,
    secretService,
    setLastSyncDate,
    SyncJobsType,
    SyncStatus,
    updateSyncJobResult,
    updateSyncJobStatus
} from '@nangohq/shared';
import { Err, getFrequencyMs, metrics, Ok, tagTraceUser } from '@nangohq/utils';
import { sendSync as sendSyncWebhook } from '@nangohq/webhooks';

import { bigQueryClient, orchestratorClient, slackService } from '../clients.js';
import { envs } from '../env.js';
import { logger } from '../logger.js';
import { SyncConflictError } from '../runtime/adapter.js';
import { capping } from '../utils/capping.js';
import { getRunnerFlags } from '../utils/flags.js';
import { pubsub } from '../utils/pubsub.js';
import { abortTaskWithId } from './operations/abort.js';
import { startScript } from './operations/start.js';
import { setTaskFailed, setTaskSuccess } from './operations/state.js';

import type { LogContext, LogContextOrigin } from '@nangohq/logs';
import type { TaskSync, TaskSyncAbort } from '@nangohq/nango-orchestrator';
import type { Config, Job } from '@nangohq/shared';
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
    SyncResult,
    SyncTypeLiteral,
    TelemetryBag
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';

export async function startSync(task: TaskSync, startScriptFn = startScript): Promise<Result<NangoProps>> {
    let logCtx: LogContextOrigin | undefined;
    let team: DBTeam | undefined;
    let environment: DBEnvironment | undefined;
    let syncJob: Job | null = null;
    let lastSyncDate: Date | null = null;
    let syncType: SyncTypeLiteral = 'full';
    let providerConfig: Config | null = null;
    let syncConfig: DBSyncConfig | null = null;
    let endUser: NangoProps['endUser'] | null = null;
    const startedAt = new Date();

    try {
        lastSyncDate = await getLastSyncDate(task.syncId);
        providerConfig = await configService.getProviderConfig(task.connection.provider_config_key, task.connection.environment_id);
        if (providerConfig === null) {
            throw new Error(`Provider config not found for connection: ${task.connection.connection_id}. TaskId: ${task.id}`);
        }

        syncConfig = await getSyncConfigRaw({
            environmentId: task.connection.environment_id,
            config_id: providerConfig.id!,
            name: task.syncName,
            isAction: false
        });
        if (!syncConfig) {
            throw new Error(`Sync config not found. TaskId: ${task.id}`);
        }
        if (!syncConfig.enabled) {
            throw new Error(`Sync is disabled: ${task.id}`);
        }

        const accountContext = await accountService.getAccountContext({ environmentId: task.connection.environment_id });
        if (!accountContext) {
            throw new Error(`Account and environment not found`);
        }
        if (accountContext.account.suspended_at) {
            return Err(new Error('Account is suspended'));
        }
        team = accountContext.account;
        environment = accountContext.environment;
        const plan = accountContext.plan;
        tagTraceUser({ ...accountContext });

        const getEndUser = await getEndUserByConnectionId(db.knex, { connectionId: task.connection.id });
        if (getEndUser.isOk()) {
            endUser = { id: getEndUser.value.id, endUserId: getEndUser.value.endUserId, orgId: getEndUser.value.organization?.organizationId || null };
        }

        syncType = syncConfig.sync_type?.toLowerCase() === 'incremental' && lastSyncDate ? 'incremental' : 'full';

        logCtx = await logContextGetter.create(
            { operation: { type: 'sync', action: 'run' } },
            {
                account: team,
                environment,
                integration: { id: providerConfig.id!, name: providerConfig.unique_key, provider: providerConfig.provider },
                connection: { id: task.connection.id, name: task.connection.connection_id },
                syncConfig: { id: syncConfig.id, name: syncConfig.sync_name },
                meta: { scriptVersion: syncConfig.version, emptyCache: task.emptyCache }
            }
        );
        logCtx.attachSpan(new OtlpSpan(logCtx.operation, startedAt));

        syncJob = await createSyncJob({
            sync_id: task.syncId,
            type: syncType === 'full' ? SyncJobsType.FULL : SyncJobsType.INCREMENTAL,
            status: SyncStatus.RUNNING,
            job_id: task.name,
            nangoConnection: task.connection,
            sync_config_id: syncConfig.id,
            run_id: task.id,
            log_id: logCtx.id
        });
        if (!syncJob) {
            throw new Error(`Failed to create sync job for sync: ${task.syncId}. TaskId: ${task.id}`);
        }

        // capping
        const cappingStatus = await capping.getStatus(
            plan,
            'function_executions',
            'function_compute_gbms',
            'function_duration_seconds',
            'records',
            'data_transfer'
        );
        if (cappingStatus.isCapped) {
            const message = cappingStatus.message || 'Your plan limits have been reached. Please upgrade your plan.';
            void logCtx.error(message, { cappingStatus });
            throw new Error(message);
        }
        // Function logs capping is just informational - it does not block syncs from running
        // nango.log() will still work, but logs won't be persisted
        const cappingFunctionLogsStatus = await capping.getStatus(plan, 'function_logs');
        if (cappingFunctionLogsStatus.isCapped) {
            const message = cappingFunctionLogsStatus.message || 'Function logs limit has been reached. Function logs will not be saved.';
            void logCtx.warn(message, { cappingFunctionLogsStatus });
        }

        void logCtx.info(`Starting sync '${task.syncName}'`, {
            syncName: task.syncName,
            syncVariant: task.syncVariant,
            syncType,
            connection: task.connection.connection_id,
            integration: task.connection.provider_config_key,
            syncId: task.syncId,
            syncJobId: syncJob.id,
            attempt: task.attempt,
            executionId: task.id
        });

        let sdkLogger: SdkLogger;
        if (cappingFunctionLogsStatus.isCapped) {
            sdkLogger = { level: 'off' };
        } else {
            sdkLogger = await environmentService.getSdkLogger(environment.id);
        }

        const defaultSecret = await secretService.getDefaultSecretForEnv(db.readOnly, environment);
        if (defaultSecret.isErr()) {
            throw defaultSecret.error;
        }

        const nangoProps: NangoProps = {
            scriptType: 'sync',
            host: getApiUrl(),
            team: {
                id: team.id,
                name: team.name
            },
            connectionId: task.connection.connection_id,
            environmentId: task.connection.environment_id,
            environmentName: environment.name,
            providerConfigKey: task.connection.provider_config_key,
            provider: providerConfig.provider,
            activityLogId: logCtx.id,
            secretKey: defaultSecret.value.secret,
            nangoConnectionId: task.connection.id,
            syncId: task.syncId,
            syncVariant: task.syncVariant,
            syncJobId: syncJob.id,
            attributes: syncConfig.attributes,
            track_deletes: syncConfig.track_deletes,
            emptyCache: task.emptyCache,
            syncConfig,
            debug: task.debug || false,
            logger: sdkLogger,
            runnerFlags: getRunnerFlags(plan),
            startedAt,
            ...(lastSyncDate ? { lastSyncDate } : {}),
            endUser,
            heartbeatTimeoutSecs: task.heartbeatTimeoutSecs,
            integrationConfig: {
                oauth_client_id: providerConfig.oauth_client_id,
                oauth_client_secret: providerConfig.oauth_client_secret,
                custom: providerConfig.custom
            },
            ...(plan?.sync_function_runtime === 'lambda'
                ? {
                      lifecycle: {
                          interruptAfterMs: envs.LAMBDA_EXECUTION_TIMEOUT_SECS * envs.LAMBDA_EXECUTION_INTERRUPT_AFTER_MULTIPLIER * 1000,
                          killAfterMs: envs.LAMBDA_EXECUTION_TIMEOUT_SECS * envs.LAMBDA_EXECUTION_KILL_AFTER_MULTIPLIER * 1000
                      }
                  }
                : {}) // non-lambda runtimes do not need interrupting/resuming long-running executions
        };

        const routingContext: RoutingContext = {
            plan: plan,
            features: syncConfig.features
        };

        if (task.debug) {
            void logCtx.debug(`Last sync date is ${lastSyncDate?.toISOString()}`);
        }

        const res = await startScriptFn({
            taskId: task.id,
            nangoProps,
            routingContext,
            logCtx: logCtx
        });

        if (res.isErr()) {
            if (res.error instanceof SyncConflictError) {
                await skipConflictingSync({ taskId: task.id, syncJobId: syncJob.id, logCtx, accountId: team.id, environmentId: environment.id });
                return Ok(nangoProps);
            }
            throw res.error;
        }
        return Ok(nangoProps);
    } catch (err) {
        const error = new NangoError('sync_script_failure', { error: err instanceof Error ? err.message : err });
        const syncJobId = syncJob?.id;
        if (syncJobId) {
            await updateSyncJobStatus(syncJobId, SyncStatus.STOPPED);
        }
        await onFailure({
            connection: task.connection,
            provider: providerConfig?.provider || 'unknown',
            providerConfig: providerConfig,
            syncId: task.syncId,
            syncVariant: task.syncVariant,
            syncName: syncConfig?.sync_name || 'unknown',
            syncType: syncType,
            syncJobId,
            activityLogId: logCtx?.id,
            debug: task.debug,
            lastSyncDate: lastSyncDate || undefined,
            team: team,
            environment,
            syncConfig,
            runTime: 0,
            models: syncConfig?.models || [],
            error,
            endUser,
            startedAt
        });
        return Err(error);
    }
}

export async function handleSyncSuccess({
    taskId,
    nangoProps,
    telemetryBag,
    functionRuntime,
    checkpoints,
    interrupted = false
}: {
    taskId: string;
    nangoProps: NangoProps;
    telemetryBag: TelemetryBag;
    functionRuntime: FunctionRuntime;
    checkpoints: CheckpointRange;
    interrupted?: boolean;
}): Promise<void> {
    const logCtx = logContextGetter.get({ id: nangoProps.activityLogId, accountId: nangoProps.team.id });
    logCtx.attachSpan(
        new OtlpSpan(
            getFormattedOperation(
                { operation: { type: 'sync', action: 'run' } },
                {
                    account: nangoProps.team,
                    environment: { id: nangoProps.environmentId, name: nangoProps.environmentName },
                    integration: { id: nangoProps.syncConfig.nango_config_id, name: nangoProps.providerConfigKey, provider: nangoProps.provider },
                    connection: { id: nangoProps.nangoConnectionId, name: nangoProps.connectionId },
                    syncConfig: { id: nangoProps.syncConfig.id, name: nangoProps.syncConfig.sync_name },
                    meta: { scriptVersion: nangoProps.syncConfig.version }
                }
            ),
            nangoProps.startedAt
        )
    );

    const runTime = (new Date().getTime() - nangoProps.startedAt.getTime()) / 1000;
    const syncType: SyncTypeLiteral = nangoProps.syncConfig.sync_type === 'full' ? 'full' : 'incremental';

    let team: DBTeam | undefined;
    let environment: DBEnvironment | undefined;
    let providerConfig: Config | null = null;

    try {
        const accountContext = await accountService.getAccountContext({ environmentId: nangoProps.environmentId });
        if (!accountContext) {
            throw new Error(`Account and environment not found`);
        }
        team = accountContext.account;
        environment = accountContext.environment;
        const plan = accountContext.plan;

        if (!nangoProps.syncJobId) {
            throw new Error('syncJobId is required to update sync status');
        }
        if (!nangoProps.syncId) {
            throw new Error('syncId is required to update sync status');
        }
        if (!nangoProps.nangoConnectionId) {
            throw new Error('connectionId is required to update sync status');
        }
        const lastSyncDate = await getLastSyncDate(nangoProps.syncId);
        const connection: ConnectionJobs = {
            id: nangoProps.nangoConnectionId,
            connection_id: nangoProps.connectionId,
            environment_id: nangoProps.environmentId,
            provider_config_key: nangoProps.providerConfigKey
        };

        providerConfig = await configService.getProviderConfig(connection.provider_config_key, connection.environment_id);
        if (!providerConfig) {
            throw new Error(`Provider config not found for connection: ${connection.connection_id}`);
        }

        const syncPayload = {
            records: {} as Record<string, SyncResult>,
            runTimeSecs: runTime
        };
        const webhookSettings = await externalWebhookService.get(nangoProps.environmentId);
        const outboundWebhookUrlOverride = webhookSettings ? await connectionService.getWebhookUrlOverride(connection) : null;
        const webhookSigningSecret = webhookSettings
            ? await customerKeyService.getWebhookSigningKeyForEnv(db.knex, nangoProps.environmentId).then((r) => {
                  if (r.isErr()) throw r.error;
                  return r.value;
              })
            : null;
        for (const model of nangoProps.syncConfig.models || []) {
            let deletedKeys: string[] = [];
            if (nangoProps.syncConfig.track_deletes) {
                void logCtx.warn(
                    `'track_deletes' is deprecated and will be removed in future versions. To detect deletions please call 'nango.trackDeletesStart()' and 'nango.trackDeletesEnd()' in your sync function.`
                );
                const res = await records.deleteOutdatedRecords({
                    environmentId: nangoProps.environmentId,
                    connectionId: nangoProps.nangoConnectionId,
                    model,
                    generation: nangoProps.syncJobId,
                    plan
                });
                if (res.isErr()) {
                    throw res.error;
                }
                deletedKeys = res.value;
                void logCtx.info(`${model}: "track_deletes" post deleted ${deletedKeys.length} records`);
            }
            if (deletedKeys.length > 0) {
                void pubsub.publisher.publish({
                    subject: 'usage',
                    type: 'usage.records',
                    payload: {
                        value: -deletedKeys.length,
                        properties: {
                            accountId: nangoProps.team.id,
                            environmentId: nangoProps.environmentId,
                            environmentName: nangoProps.environmentName,
                            integrationId: nangoProps.providerConfigKey,
                            connectionId: nangoProps.connectionId,
                            syncId: nangoProps.syncId,
                            model
                        }
                    }
                });
            }

            const updatedResults: Record<string, SyncResult> = {
                [model]: {
                    added: 0,
                    updated: 0,
                    deleted: deletedKeys.length
                }
            };

            const syncResult = await updateSyncJobResult(nangoProps.syncJobId, updatedResults, model);
            if (!syncResult) {
                await onFailure({
                    team,
                    environment,
                    connection,
                    provider: nangoProps.provider,
                    providerConfig,
                    syncId: nangoProps.syncId,
                    syncVariant: nangoProps.syncVariant || 'base',
                    syncName: nangoProps.syncConfig.sync_name,
                    syncType,
                    syncJobId: nangoProps.syncJobId,
                    debug: nangoProps.debug,
                    activityLogId: nangoProps.activityLogId,
                    models: [model],
                    runTime,
                    syncConfig: nangoProps.syncConfig,
                    error: new NangoError('sync_job_update_failure', { syncJobId: nangoProps.syncJobId, model }),
                    endUser: nangoProps.endUser,
                    startedAt: nangoProps.startedAt,
                    telemetryBag,
                    functionRuntime
                });
                return;
            }

            const { result } = syncResult;

            let added = 0;
            let updated = 0;
            let deleted = 0;

            if (result && result[model]) {
                const modelResult = result[model];
                added = modelResult.added;
                updated = modelResult.updated;
                deleted = modelResult.deleted;
            } else {
                // legacy json structure
                added = (result?.['added'] as unknown as number) ?? 0;
                updated = (result?.['updated'] as unknown as number) ?? 0;
                deleted = (result?.['deleted'] as unknown as number) ?? 0;
            }

            syncPayload.records[model] = { added, updated, deleted };

            if (webhookSettings && webhookSigningSecret && environment) {
                const span = tracer.startSpan('jobs.sync.webhook', {
                    tags: {
                        environmentId: nangoProps.environmentId,
                        connectionId: nangoProps.connectionId,
                        syncId: nangoProps.syncId,
                        syncJobId: nangoProps.syncJobId,
                        syncSuccess: true,
                        model
                    }
                });
                void tracer.scope().activate(span, async () => {
                    try {
                        if (team && environment && providerConfig) {
                            const res = await sendSyncWebhook({
                                account: team,
                                connection: connection,
                                environment: environment,
                                secret: webhookSigningSecret,
                                syncConfig: nangoProps.syncConfig,
                                syncVariant: nangoProps.syncVariant || 'base',
                                providerConfig,
                                webhookSettings,
                                webhookUrlOverride: outboundWebhookUrlOverride,
                                model,
                                now: nangoProps.startedAt,
                                success: true,
                                responseResults: {
                                    added,
                                    updated,
                                    deleted
                                },
                                operation: lastSyncDate ? SyncJobsType.INCREMENTAL : SyncJobsType.FULL,
                                checkpoints
                            });

                            if (res.isErr()) {
                                throw new Error(`Failed to send webhook for sync: ${nangoProps.syncConfig.sync_name}`);
                            }
                        } else {
                            const missing: string[] = [];
                            if (!team) {
                                missing.push('team');
                            }

                            if (!environment) {
                                missing.push('environment');
                            }

                            if (!providerConfig) {
                                missing.push('providerConfig');
                            }

                            throw new Error(`Failed to send webhook for sync: ${nangoProps.syncConfig.sync_name}, missing ${missing.join(',')}`);
                        }
                    } catch (err) {
                        span?.setTag('error', err);
                    } finally {
                        span.finish();
                    }
                });
            }
        }

        await logCtx.enrichOperation({
            meta: {
                ...syncPayload,
                checkpoints,
                interrupted
            }
        });

        void logCtx.info(
            `${nangoProps.syncConfig.sync_type ? nangoProps.syncConfig.sync_type.replace(/^./, (c) => c.toUpperCase()) : 'The '} sync '${nangoProps.syncConfig.sync_name}' completed successfully`,
            {
                ...syncPayload,
                checkpoints,
                interrupted
            }
        );

        // set the last sync date to when the sync started in case
        // the sync is long running to make sure we wouldn't miss
        // any changes while the sync is running
        await setLastSyncDate(nangoProps.syncId, nangoProps.startedAt);

        if (nangoProps.syncJobId) {
            await updateSyncJobStatus(nangoProps.syncJobId, SyncStatus.SUCCESS);
        }
        await setTaskSuccess({
            taskId,
            output: null,
            ...(interrupted ? { nextExecutionInMs: 0 } : {}) // if the sync was interrupted, we trigger next execution immediately
        });

        void slackService.removeFailingConnection({
            connection,
            name: nangoProps.syncVariant === 'base' ? nangoProps.syncConfig.sync_name : `${nangoProps.syncConfig.sync_name}::${nangoProps.syncVariant}`,
            type: 'sync',
            originalActivityLogId: nangoProps.activityLogId,
            provider: nangoProps.provider
        });

        await errorNotificationService.sync.clear({
            sync_id: nangoProps.syncId,
            connection_id: nangoProps.nangoConnectionId
        });

        void bigQueryClient.insert({
            executionType: 'sync',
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
            syncId: nangoProps.syncId,
            syncVariant: nangoProps.syncVariant!,
            scriptVersion: nangoProps.syncConfig.version,
            content: `The sync "${nangoProps.syncConfig.sync_name}" has been completed successfully.`,
            runTimeInSeconds: runTime,
            createdAt: Date.now(),
            internalIntegrationId: nangoProps.syncConfig.nango_config_id,
            endUser: nangoProps.endUser,
            source: nangoProps.syncConfig.source
        });

        const sync = await getSyncById(nangoProps.syncId);
        const frequency = sync?.frequency || nangoProps.syncConfig.runs;
        let frequencyMs = 0;
        if (frequency) {
            const res: Result<number> = getFrequencyMs(frequency);
            if (res.isOk()) {
                frequencyMs = res.value;
            }
        }

        void pubsub.publisher.publish({
            subject: 'usage',
            type: 'usage.function_executions',
            payload: {
                value: 1,
                properties: {
                    accountId: team.id,
                    environmentId: environment.id,
                    environmentName: environment.name,
                    integrationId: nangoProps.providerConfigKey,
                    connectionId: connection.connection_id,
                    type: 'sync',
                    functionName: nangoProps.syncConfig.sync_name,
                    success: true,
                    frequencyMs,
                    telemetryBag,
                    runtime: functionRuntime
                }
            }
        });

        await logCtx.success();
    } catch (err) {
        await onFailure({
            team,
            environment,
            connection: {
                id: nangoProps.nangoConnectionId,
                connection_id: nangoProps.connectionId,
                environment_id: nangoProps.environmentId,
                provider_config_key: nangoProps.providerConfigKey
            },
            provider: nangoProps.provider,
            providerConfig,
            syncId: nangoProps.syncId!,
            syncVariant: nangoProps.syncVariant!,
            syncName: nangoProps.syncConfig.sync_name,
            syncType,
            syncJobId: nangoProps.syncJobId!,
            activityLogId: nangoProps.activityLogId,
            syncConfig: nangoProps.syncConfig,
            debug: nangoProps.debug,
            models: nangoProps.syncConfig.models || [],

            runTime: (new Date().getTime() - nangoProps.startedAt.getTime()) / 1000,
            failureSource: ErrorSourceEnum.CUSTOMER,
            isCancel: false,
            error: new NangoError('sync_script_failure', { error: err instanceof Error ? err.message : err }),
            endUser: nangoProps.endUser,
            startedAt: nangoProps.startedAt,
            telemetryBag,
            functionRuntime
        });
    }
}

/** Skips a run whose sync is already running. No onFailure, so no failure webhook. */
async function skipConflictingSync({
    taskId,
    syncJobId,
    logCtx,
    accountId,
    environmentId
}: {
    taskId: string;
    syncJobId: number | undefined;
    logCtx: LogContext;
    accountId: number;
    environmentId: number;
}): Promise<void> {
    metrics.increment(metrics.Types.JOBS_SYNC_SKIPPED_CONFLICT, 1, { accountId, environmentId });
    if (syncJobId) {
        await updateSyncJobStatus(syncJobId, SyncStatus.STOPPED);
    }
    void logCtx.warn('Skipped: another run of this sync is still in progress on this connection.', { taskId });
    await logCtx.cancel();
    await setTaskSuccess({ taskId, output: { skipped: 'sync_conflict' } });
}

export async function handleSyncConflict({ taskId, nangoProps }: { taskId: string; nangoProps: NangoProps }): Promise<void> {
    const logCtx = logContextGetter.get({ id: nangoProps.activityLogId, accountId: nangoProps.team.id });
    await skipConflictingSync({
        taskId,
        syncJobId: nangoProps.syncJobId,
        logCtx,
        accountId: nangoProps.team.id,
        environmentId: nangoProps.environmentId
    });
}

export async function handleSyncError({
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
    telemetryBag?: TelemetryBag | undefined;
    functionRuntime?: FunctionRuntime | undefined;
    checkpoints: CheckpointRange;
}): Promise<void> {
    let team: DBTeam | undefined;
    let environment: DBEnvironment | undefined;
    let providerConfig: Config | null = null;

    const accountAndEnv = await accountService.getAccountContext({ environmentId: nangoProps.environmentId });
    if (accountAndEnv) {
        team = accountAndEnv.account;
        environment = accountAndEnv.environment;
    }

    providerConfig = await configService.getProviderConfig(nangoProps.providerConfigKey, nangoProps.environmentId);
    if (!providerConfig) {
        throw new Error(`Provider config not found for connection: ${nangoProps.nangoConnectionId}`);
    }

    if (nangoProps.syncJobId) {
        await updateSyncJobStatus(nangoProps.syncJobId, SyncStatus.STOPPED);
    }
    await setTaskFailed({ taskId, error });

    await onFailure({
        team,
        environment,
        connection: {
            id: nangoProps.nangoConnectionId,
            connection_id: nangoProps.connectionId,
            environment_id: nangoProps.environmentId,
            provider_config_key: nangoProps.providerConfigKey
        },
        provider: nangoProps.provider,
        providerConfig,
        syncId: nangoProps.syncId!,
        syncVariant: nangoProps.syncVariant!,
        syncName: nangoProps.syncConfig.sync_name,
        syncType: nangoProps.syncConfig.sync_type!,
        syncJobId: nangoProps.syncJobId!,
        activityLogId: nangoProps.activityLogId,
        lastSyncDate: nangoProps.lastSyncDate,
        debug: nangoProps.debug,
        syncConfig: nangoProps.syncConfig,
        models: nangoProps.syncConfig.models || [],
        runTime: (new Date().getTime() - nangoProps.startedAt.getTime()) / 1000,
        failureSource: ErrorSourceEnum.CUSTOMER,
        isCancel: false,
        error,
        endUser: nangoProps.endUser,
        startedAt: nangoProps.startedAt,
        telemetryBag,
        functionRuntime,
        checkpoints
    });
}

export async function abortSync(task: TaskSyncAbort): Promise<Result<void>> {
    try {
        const accountAndEnv = await accountService.getAccountContext({ environmentId: task.connection.environment_id });
        if (!accountAndEnv) {
            throw new Error(`Account and environment not found`);
        }
        const { account: team, environment } = accountAndEnv;

        const abortedScript = await abortTaskWithId({
            taskId: task.abortedTask.id,
            teamId: team.id,
            environmentId: task.connection.environment_id
        });
        if (abortedScript.isErr()) {
            logger.error(`failed to abort script for task ${task.abortedTask.id}`, abortedScript.error);
        }

        const syncJob = await getSyncJobByRunId(task.abortedTask.id);
        if (!syncJob) {
            throw new Error(`Sync job not found for syncId: ${task.syncId}`);
        }

        const providerConfig = await configService.getProviderConfig(task.connection.provider_config_key, task.connection.environment_id);
        if (providerConfig === null) {
            throw new Error(`Provider config not found for connection: ${task.connection.connection_id}. TaskId: ${task.id}`);
        }

        const syncConfig = await getSyncConfigRaw({
            environmentId: providerConfig.environment_id,
            config_id: providerConfig.id!,
            name: task.syncName,
            isAction: false
        });

        if (!syncConfig) {
            throw new Error(`Sync config not found. TaskId: ${task.id}`);
        }
        if (!syncConfig.enabled) {
            throw new Error(`Sync is disabled: ${task.id}`);
        }

        await updateSyncJobStatus(syncJob.id, SyncStatus.STOPPED);

        const getEndUser = await getEndUserByConnectionId(db.knex, { connectionId: task.connection.id });

        const isCancel = task.abortedTask.state === 'CANCELLED';
        const lastSyncDate = await getLastSyncDate(task.syncId);
        await onFailure({
            connection: {
                id: task.connection.id,
                connection_id: task.connection.connection_id,
                environment_id: task.connection.environment_id,
                provider_config_key: task.connection.provider_config_key
            },
            provider: providerConfig.provider,
            providerConfig,
            syncId: task.syncId,
            syncVariant: task.syncVariant,
            syncType: syncConfig.sync_type!,
            syncName: syncConfig.sync_name,
            syncJobId: syncJob.id,
            activityLogId: syncJob.log_id!,
            debug: task.debug,
            team,
            environment,
            models: [],
            isCancel,
            failureSource: ErrorSourceEnum.CUSTOMER,
            syncConfig,
            runTime: 0,
            error: new NangoError('sync_script_failure', task.reason),
            endUser: getEndUser.isOk()
                ? { id: getEndUser.value.id, endUserId: getEndUser.value.endUserId, orgId: getEndUser.value.organization?.organizationId || null }
                : null,
            lastSyncDate: lastSyncDate || undefined,
            startedAt: new Date()
        });
        await setTaskSuccess({ taskId: task.id, output: {} });
        return Ok(undefined);
    } catch (err) {
        const error = new Error(`Failed to cancel`, { cause: err });
        const setFailed = await orchestratorClient.failed({ taskId: task.id, error });
        if (setFailed.isErr()) {
            logger.error(`failed to set cancel task ${task.id} as failed`, setFailed.error);
        }
        return Err(error);
    }
}

async function onFailure({
    team,
    environment,
    connection,
    provider,
    providerConfig,
    syncId,
    syncVariant,
    syncName,
    syncType,
    syncJobId,
    lastSyncDate,
    activityLogId,
    debug,
    models,
    syncConfig,
    runTime,
    isCancel,
    failureSource,
    error,
    endUser,
    startedAt,
    telemetryBag,
    functionRuntime,
    checkpoints
}: {
    team?: DBTeam | undefined;
    environment?: DBEnvironment | undefined;
    connection: ConnectionJobs;
    provider: string;
    providerConfig: Config | null;
    syncId: string;
    syncVariant: string;
    syncName: string;
    syncType: SyncTypeLiteral;
    syncJobId: number | undefined;
    lastSyncDate?: Date | undefined;
    activityLogId?: string | undefined;
    debug: boolean;
    models: string[];
    runTime: number;
    startedAt: Date;
    isCancel?: boolean;
    syncConfig: DBSyncConfig | null;
    failureSource?: ErrorSourceEnum;
    error: NangoError;
    endUser: NangoProps['endUser'];
    telemetryBag?: TelemetryBag | undefined;
    functionRuntime?: FunctionRuntime | undefined;
    checkpoints?: CheckpointRange | undefined;
}): Promise<void> {
    const logCtx = activityLogId && team ? logContextGetter.get({ id: activityLogId, accountId: team.id }) : null;

    if (team && environment) {
        if (logCtx) {
            try {
                void slackService.reportFailure({
                    account: team,
                    environment,
                    connection,
                    name: syncVariant === 'base' ? syncName : `${syncName}::${syncVariant}`,
                    type: 'sync',
                    originalActivityLogId: logCtx.id,
                    provider
                });
            } catch {
                errorManager.report('slack notification service reported a failure', {
                    environmentId: connection.environment_id,
                    source: ErrorSourceEnum.PLATFORM,
                    operation: LogActionEnum.SYNC,
                    metadata: {
                        syncName: syncName,
                        connectionDetails: connection,
                        syncId: syncId,
                        syncJobId: syncJobId,
                        syncType: syncType,
                        debug: debug
                    }
                });
            }
        }
        void bigQueryClient.insert({
            executionType: 'sync',
            connectionId: connection.connection_id,
            internalConnectionId: connection.id,
            accountId: team.id,
            accountName: team.name,
            scriptName: syncName,
            scriptType: 'sync',
            environmentId: environment.id,
            environmentName: environment.name,
            provider,
            providerConfigKey: connection.provider_config_key,
            status: 'failed',
            syncId: syncId,
            syncVariant: syncVariant || 'base',
            scriptVersion: syncConfig?.version,
            content: error.message,
            runTimeInSeconds: runTime,
            createdAt: Date.now(),
            internalIntegrationId: syncConfig?.nango_config_id || null,
            endUser,
            source: syncConfig?.source
        });
    }

    if (team) {
        logCtx?.attachSpan(
            new OtlpSpan(
                getFormattedOperation(
                    { operation: { type: 'sync', action: 'run' } },
                    {
                        account: team,
                        environment: environment,
                        integration: providerConfig
                            ? { id: providerConfig.id!, name: providerConfig?.unique_key, provider: providerConfig.provider }
                            : undefined,
                        connection: { id: connection.id, name: connection.connection_id },
                        syncConfig: syncConfig ? { id: syncConfig.id, name: syncName } : undefined,
                        meta: syncConfig ? { scriptVersion: syncConfig.version } : undefined
                    }
                ),
                new Date(startedAt)
            )
        );
    }

    if (environment) {
        const webhookSettings = await externalWebhookService.get(environment.id);
        const outboundWebhookUrlOverride = webhookSettings ? await connectionService.getWebhookUrlOverride(connection) : null;

        if (team && syncConfig && providerConfig && webhookSettings) {
            const span = tracer.startSpan('jobs.sync.webhook', {
                tags: {
                    environmentId: environment.id,
                    connectionId: connection.id,
                    syncId: syncId,
                    syncJobId: syncJobId,
                    syncSuccess: false
                }
            });
            const webhookSigningKey = await customerKeyService.getWebhookSigningKeyForEnv(db.knex, environment.id);
            if (webhookSigningKey.isErr()) {
                throw webhookSigningKey.error;
            }

            void tracer.scope().activate(span, async () => {
                try {
                    const res = await sendSyncWebhook({
                        account: team,
                        providerConfig,
                        syncConfig,
                        syncVariant,
                        connection: connection,
                        environment: environment,
                        secret: webhookSigningKey.value,
                        webhookSettings,
                        webhookUrlOverride: outboundWebhookUrlOverride,
                        model: models.join(','),
                        success: false,
                        error: {
                            type: 'script_error',
                            description: error.message,
                            ...('payload' in error && error.payload ? { payload: error.payload } : {}),
                            ...(error.additional_properties ? { additional_properties: error.additional_properties } : {})
                        },
                        now: lastSyncDate,
                        operation: lastSyncDate ? SyncJobsType.INCREMENTAL : SyncJobsType.FULL,
                        checkpoints
                    });

                    if (res.isErr()) {
                        throw new Error(`Failed to send webhook for sync: ${syncName}`);
                    }
                } catch (err) {
                    span?.setTag('error', err);
                } finally {
                    span.finish();
                }
            });
        }
    }

    void logCtx?.error(error.message, { error, checkpoints });
    await logCtx?.enrichOperation({ error, meta: { checkpoints } });
    if (isCancel) {
        await logCtx?.cancel();
    } else {
        await logCtx?.failed();
    }

    errorManager.report(error.message, {
        environmentId: connection.environment_id,
        source: failureSource || ErrorSourceEnum.PLATFORM,
        operation: LogActionEnum.SYNC,
        metadata: {
            syncName: syncName,
            connectionDetails: connection,
            syncId: syncId,
            syncJobId: syncJobId,
            syncType: 'sync',
            debug: debug
        }
    });

    if (logCtx) {
        await errorNotificationService.sync.create({
            action: 'run',
            type: 'sync',
            sync_id: syncId,
            connection_id: connection.id,
            log_id: logCtx.id,
            active: true
        });
    }

    if (team) {
        void pubsub.publisher.publish({
            subject: 'usage',
            type: 'usage.function_executions',
            payload: {
                value: 1,
                properties: {
                    accountId: team.id,
                    environmentId: environment ? environment.id : -1,
                    environmentName: environment ? environment.name : 'unknown',
                    integrationId: providerConfig?.unique_key || 'unknown',
                    connectionId: connection.connection_id,
                    functionName: syncName,
                    type: 'sync',
                    success: false,
                    telemetryBag,
                    runtime: functionRuntime
                }
            }
        });
    }
}
