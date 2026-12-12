import tracer from 'dd-trace';
import ddtags from 'dd-trace/ext/tags.js';
import { v4 as uuid } from 'uuid';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { maxScheduleNamesPerSearch } from '@nangohq/nango-orchestrator';
import { Err, errorToObject, getCheckpointKey, getFrequencyMs, MIN_SYNC_FREQUENCY_MS, Ok, stringifyError } from '@nangohq/utils';

import { envs } from '../env.js';
import { hardDeleteCheckpoints } from '../index.js';
import { SyncCommand, SyncStatus } from '../models/index.js';
import { LogActionEnum } from '../models/Telemetry.js';
import accountService from '../services/account.service.js';
import { getSyncConfigRaw } from '../services/sync/config/config.service.js';
import { isSyncJobRunning, updateSyncJobStatus } from '../services/sync/job.service.js';
import { clearLastSyncDate } from '../services/sync/sync.service.js';
import { deserializeNangoError, NangoError } from '../utils/error.js';
import errorManager, { ErrorSourceEnum } from '../utils/error.manager.js';

import type { NangoIntegrationData, Sync } from '../models/index.js';
import type { Config as ProviderConfig } from '../models/Provider.js';
import type { LogContext, LogContextGetter, LogContextOrigin } from '@nangohq/logs';
import type {
    ClientError,
    ExecuteActionAsyncProps,
    ExecuteActionProps,
    ExecuteActionReturn,
    ExecuteAsyncReturn,
    ExecuteFunctionProps,
    ExecuteFunctionReturn,
    ExecuteOnEventProps,
    ExecuteReturn,
    ExecuteSyncProps,
    ExecuteWebhookProps,
    GetOutputReturn,
    OrchestratorSchedule,
    OrchestratorTask,
    RecurringProps,
    SchedulesReturn,
    TaskOutput,
    VoidReturn
} from '@nangohq/nango-orchestrator';
import type { RecordCount } from '@nangohq/records';
import type {
    AsyncActionResponse,
    AsyncFunctionResponse,
    ConnectionInternal,
    ConnectionJobs,
    DBConnection,
    DBConnectionDecrypted,
    DBEnvironment,
    DBFunctionInstance,
    DBSyncConfig,
    FunctionTrigger
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { JsonValue } from 'type-fest';

/** The caller's part of a debounce key. The client adds the environment, the connection and the function in front of it. */
export interface CallerDebounce {
    key: string;
    ttlMs: number;
}

/** The outcome of the earlier execution that holds a debounce key. */
export type DebouncedExecution =
    | { status: 'succeeded'; completedAt: string; output: JsonValue }
    | { status: 'failed'; completedAt: string | undefined; error: NangoError };

const debounceNotSupportedMessage = 'Debounce is not supported for asynchronous executions or executions with retries';

const failedTaskErrors = new Set(['task_failed_error', 'task_expired_error', 'task_cancelled_error']);

function debouncedExecution(
    res: Result<{ output: JsonValue; debounced: boolean; completedAt: string } | { kind: 'scheduled' }, ClientError>,
    toNangoError: (err: ClientError) => NangoError
): DebouncedExecution | null {
    if (res.isOk()) {
        return 'debounced' in res.value && res.value.debounced ? { status: 'succeeded', completedAt: res.value.completedAt, output: res.value.output } : null;
    }
    return res.error.debounced && failedTaskErrors.has(res.error.name)
        ? { status: 'failed', completedAt: res.error.completedAt, error: toNangoError(res.error) }
        : null;
}

function functionError(err: ClientError): NangoError {
    return deserializeNangoError(err.payload) || new NangoError('function_failure', { error: err.message, ...(err.payload ? { payload: err.payload } : {}) });
}

function actionError(err: ClientError): NangoError {
    return (
        deserializeNangoError(err.payload) || new NangoError('action_script_failure', { error: err.message, ...(err.payload ? { payload: err.payload } : {}) })
    );
}

export interface RecordsServiceInterface {
    deleteRecords({
        environmentId,
        connectionId,
        model,
        mode
    }: {
        environmentId: number;
        connectionId: number;
        model: string;
        mode: 'hard' | 'soft' | 'prune';
    }): Promise<Result<{ count: number; lastCursor: string | null }>>;
    getCountsByModel({
        connectionId,
        environmentId,
        models
    }: {
        connectionId: number;
        environmentId: number;
        models?: string[] | undefined;
    }): Promise<Result<Record<string, RecordCount>>>;
}

// TODO: move to @nangohq/types (with the rest of the ochestrator public types)
export interface OrchestratorClientInterface {
    recurring(props: RecurringProps): Promise<Result<{ scheduleId: string }>>;
    recurring(props: RecurringProps[]): Promise<Result<{ scheduleIds: string[] }>>;
    deleteSchedules({ scheduleNames }: { scheduleNames: string[] }): Promise<VoidReturn>;
    executeAction(props: ExecuteActionProps): Promise<ExecuteActionReturn>;
    executeActionAsync(props: ExecuteActionAsyncProps): Promise<ExecuteAsyncReturn>;
    executeFunction(props: ExecuteFunctionProps): Promise<ExecuteFunctionReturn>;
    executeWebhook(props: ExecuteWebhookProps): Promise<ExecuteReturn>;
    executeOnEvent(props: ExecuteOnEventProps & { async: boolean }): Promise<VoidReturn>;
    executeSync(props: ExecuteSyncProps): Promise<VoidReturn>;
    pauseSync({ scheduleName }: { scheduleName: string }): Promise<VoidReturn>;
    unpauseSync({ scheduleName, preserveIfPaused }: { scheduleName: string; preserveIfPaused?: boolean | undefined }): Promise<VoidReturn>;
    deleteSync({ scheduleName }: { scheduleName: string }): Promise<VoidReturn>;
    deleteSyncs({ scheduleNames }: { scheduleNames: string[] }): Promise<VoidReturn>;
    updateSyncFrequency({ scheduleName, frequencyMs }: { scheduleName: string; frequencyMs: number }): Promise<VoidReturn>;
    cancel({ taskId, reason }: { taskId: string; reason: string }): Promise<Result<OrchestratorTask>>;
    searchSchedules({ scheduleNames, limit }: { scheduleNames: string[]; limit: number }): Promise<SchedulesReturn>;
    getOutput({ retryKey, ownerKey }: { retryKey: string; ownerKey: string }): Promise<GetOutputReturn>;
}

const FunctionScheduleId = {
    get: ({ environmentId, id }: { environmentId: number; id: number }): string => {
        return `environment:${environmentId}:functioninstance:${id}`;
    },
    parse: (id: string): Result<{ environmentId: number; id: number }> => {
        const parts = id.split(':');
        if (
            parts.length !== 4 ||
            parts[0] !== 'environment' ||
            isNaN(Number(parts[1])) ||
            parts[2] !== 'functioninstance' ||
            !parts[3] ||
            isNaN(Number(parts[3]))
        ) {
            return Err(`Invalid function instance id: ${id}. expected format: environment:<environmentId>:functioninstance:<id>`);
        }
        return Ok({ environmentId: Number(parts[1]), id: Number(parts[3]) });
    }
};

const ScheduleName = {
    get: ({ environmentId, syncId }: { environmentId: number; syncId: string }): string => {
        return `environment:${environmentId}:sync:${syncId}`;
    },
    parse: (scheduleName: string): Result<{ environmentId: number; syncId: string }> => {
        const parts = scheduleName.split(':');
        if (parts.length !== 4 || parts[0] !== 'environment' || isNaN(Number(parts[1])) || parts[2] !== 'sync' || !parts[3] || parts[3].length === 0) {
            return Err(`Invalid schedule name: ${scheduleName}. expected format: environment:<environmentId>:sync:<syncId>`);
        }
        return Ok({ environmentId: Number(parts[1]), syncId: parts[3] });
    }
};

export class Orchestrator {
    private client: OrchestratorClientInterface;

    public constructor(client: OrchestratorClientInterface) {
        this.client = client;
    }

    async searchSchedules(props: { syncId: string; environmentId: number }[]): Promise<Result<Map<string, OrchestratorSchedule>>> {
        const scheduleNames = props.map(({ syncId, environmentId }) => ScheduleName.get({ environmentId, syncId }));
        const scheduleMap = new Map<string, OrchestratorSchedule>();
        for (let i = 0; i < scheduleNames.length; i += maxScheduleNamesPerSearch) {
            const batch = scheduleNames.slice(i, i + maxScheduleNamesPerSearch);
            const schedules = await this.client.searchSchedules({ scheduleNames: batch, limit: batch.length });
            if (schedules.isErr()) {
                return Err(`Failed to get schedules: ${stringifyError(schedules.error)}`);
            }
            for (const schedule of schedules.value) {
                const parsed = ScheduleName.parse(schedule.name);
                if (parsed.isOk()) {
                    scheduleMap.set(parsed.value.syncId, schedule);
                }
            }
        }
        return Ok(scheduleMap);
    }

    async invokeFunction({
        environment,
        connection,
        functionUuid,
        trigger,
        async,
        retryMax,
        maxConcurrency,
        debounce,
        logCtx
    }: {
        environment: DBEnvironment;
        connection: ConnectionJobs;
        functionUuid: string;
        trigger: FunctionTrigger;
        async: boolean;
        retryMax: number;
        maxConcurrency: number;
        debounce?: CallerDebounce | undefined;
        logCtx: LogContext;
    }): Promise<Result<AsyncFunctionResponse | { data: JsonValue } | { debounced: DebouncedExecution }, NangoError>> {
        try {
            const groupKey = `function:environment:${environment.id}:connection:${connection.id}:function:${functionUuid}`;
            const executionId = `${groupKey}:at:${new Date().toISOString()}:${uuid()}`;
            const args = {
                functionUuid,
                connection: {
                    id: connection.id,
                    connection_id: connection.connection_id,
                    provider_config_key: connection.provider_config_key,
                    environment_id: connection.environment_id
                },
                activityLogId: logCtx.id,
                trigger,
                async
            };

            if (debounce && (async || retryMax > 0)) {
                throw new NangoError('function_failure', { error: debounceNotSupportedMessage });
            }
            const props = { name: executionId, group: { key: groupKey, maxConcurrency }, ownerKey: getEnvironmentOwnerKey(environment.id) };
            const res = debounce
                ? await this.client.executeFunction({
                      ...props,
                      debounce: {
                          key: `environment:${environment.id}:connection:${connection.id}:function:${functionUuid}:${debounce.key}`,
                          ttlMs: debounce.ttlMs
                      },
                      args: { ...args, async: false }
                  })
                : await this.client.executeFunction({ ...props, retry: { count: 0, max: retryMax }, args });
            const debounced = debouncedExecution(res, functionError);
            if (debounced) {
                return Ok({ debounced });
            }
            if (res.isErr()) {
                if (async) {
                    throw res.error;
                }

                throw functionError(res.error);
            }

            if (res.value.kind === 'scheduled') {
                void logCtx.info('The function was successfully scheduled for asynchronous execution', {
                    functionUuid,
                    connection: connection.connection_id,
                    integration: connection.provider_config_key
                });
                return Ok({
                    id: res.value.retryKey,
                    statusUrl: `/connections/${encodeURIComponent(connection.connection_id)}/functions/${functionUuid}/invocations/${res.value.retryKey}`
                });
            }

            void logCtx.enrichOperation({
                meta: { truncated_response: envs.NANGO_LOG_FUNCTION_OUTPUT ? JSON.stringify(res.value.output)?.slice(0, 100) : 'REDACTED' }
            });

            return Ok({ data: res.value.output });
        } catch (err) {
            let formattedError: NangoError;
            if (err instanceof NangoError) {
                formattedError = err;
            } else {
                formattedError = new NangoError('function_failure', { error: errorToObject(err) });
            }

            return Err(formattedError);
        }
    }

    async triggerAction<T = unknown>({
        accountId,
        connection,
        actionName,
        input,
        retryMax,
        async,
        maxConcurrency,
        debounce,
        logCtx
    }: {
        accountId: number;
        connection: DBConnection | DBConnectionDecrypted;
        actionName: string;
        input: unknown;
        retryMax: number;
        async: boolean;
        maxConcurrency: number;
        debounce?: CallerDebounce | undefined;
        logCtx: LogContext;
    }): Promise<Result<AsyncActionResponse | { data: T } | { debounced: DebouncedExecution }, NangoError>> {
        const activeSpan = tracer.scope().active();
        const spanTags = {
            'account.id': accountId,
            'action.name': actionName,
            'connection.id': connection.id,
            'connection.connection_id': connection.connection_id,
            'connection.provider_config_key': connection.provider_config_key,
            'connection.environment_id': connection.environment_id,
            async
        };

        const span = tracer.startSpan('execute.action', {
            tags: spanTags,
            ...(activeSpan ? { childOf: activeSpan } : {})
        });
        try {
            if (await getFlags().shouldKeepActionTrace(connection.environment_id)) {
                span.setTag(ddtags.MANUAL_KEEP, true);
            }
            let parsedInput: JsonValue = null;
            try {
                // Only an absent input is null. A truthiness check here turned false, 0 and "" into null.
                parsedInput = input === undefined ? null : JSON.parse(JSON.stringify(input));
            } catch (err) {
                const errorMsg = `Execute: Failed to parse input '${JSON.stringify(input)}': ${stringifyError(err)}`;
                const error = new NangoError('action_failure', { error: errorMsg });
                throw error;
            }
            const groupKey = `action:environment:${connection.environment_id}`;
            const executionId = `${groupKey}:connection:${connection.id}:action:${actionName}:at:${new Date().toISOString()}:${uuid()}`;
            const args = {
                actionName,
                connection: {
                    id: connection.id,
                    connection_id: connection.connection_id,
                    provider_config_key: connection.provider_config_key,
                    environment_id: connection.environment_id
                },
                activityLogId: logCtx.id,
                input: parsedInput,
                async
            };

            if (debounce && (async || retryMax > 0)) {
                throw new NangoError('action_failure', { error: debounceNotSupportedMessage });
            }

            if (async) {
                const res = await this.client.executeActionAsync({
                    name: executionId,
                    group: { key: groupKey, maxConcurrency: 1 }, // async actions runs sequentially per environment
                    retry: { count: 0, max: retryMax },
                    ownerKey: getEnvironmentOwnerKey(connection.environment_id),
                    args
                });
                if (res.isErr()) {
                    throw res.error;
                }
                void logCtx.info('The action was successfully scheduled for asynchronous execution', {
                    action: actionName,
                    connection: connection.connection_id,
                    integration: connection.provider_config_key
                });
                const { retryKey } = res.value;
                return Ok({ id: retryKey, statusUrl: `/action/${retryKey}` });
            }

            const props = { name: executionId, group: { key: groupKey, maxConcurrency }, ownerKey: getEnvironmentOwnerKey(connection.environment_id) };
            const actionResult = debounce
                ? await this.client.executeAction({
                      ...props,
                      debounce: {
                          key: `environment:${connection.environment_id}:connection:${connection.id}:action:${actionName}:${debounce.key}`,
                          ttlMs: debounce.ttlMs
                      },
                      args: { ...args, async: false }
                  })
                : await this.client.executeAction({ ...props, args });
            const debounced = debouncedExecution(actionResult, actionError);
            if (debounced) {
                return Ok({ debounced });
            }

            const res = actionResult.mapError(actionError);

            if (res.isErr()) {
                throw res.error;
            }

            void logCtx.enrichOperation({
                meta: { truncated_response: envs.NANGO_LOG_FUNCTION_OUTPUT ? JSON.stringify(res.value.output)?.slice(0, 100) : 'REDACTED' }
            });

            return Ok({ data: res.value.output as T });
        } catch (err) {
            let formattedError: NangoError;
            if (err instanceof NangoError) {
                formattedError = err;
            } else {
                formattedError = new NangoError('action_failure', { error: errorToObject(err) });
            }

            span.setTag('error', formattedError);
            return Err(formattedError);
        } finally {
            span.finish();
        }
    }

    async triggerWebhook<T = unknown>({
        connection,
        webhookName,
        syncConfig,
        input,
        maxConcurrency,
        logCtx
    }: {
        connection: ConnectionJobs;
        webhookName: string;
        syncConfig: DBSyncConfig;
        input: object;
        maxConcurrency: number;
        logCtx: LogContext;
    }): Promise<Result<T, NangoError>> {
        const activeSpan = tracer.scope().active();
        const spanTags = {
            'webhook.name': webhookName,
            'connection.id': connection.id,
            'connection.connection_id': connection.connection_id,
            'connection.provider_config_key': connection.provider_config_key,
            'connection.environment_id': connection.environment_id
        };

        const span = tracer.startSpan('execute.webhook', {
            tags: spanTags,
            ...(activeSpan ? { childOf: activeSpan } : {})
        });

        try {
            let parsedInput = null;
            try {
                parsedInput = input ? JSON.parse(JSON.stringify(input)) : null;
            } catch (err) {
                const errorMsg = `Execute: Failed to parse input '${JSON.stringify(input)}': ${stringifyError(err)}`;
                const error = new NangoError('webhook_failure', { error: errorMsg });
                throw error;
            }
            const groupKey = `webhook:environment:${connection.environment_id}`;
            const executionId = `${groupKey}:connection:${connection.id}:webhook:${webhookName}:at:${new Date().toISOString()}:${uuid()}`;
            const args = {
                webhookName,
                parentSyncName: syncConfig.sync_name,
                connection: {
                    id: connection.id,
                    connection_id: connection.connection_id,
                    provider_config_key: connection.provider_config_key,
                    environment_id: connection.environment_id
                },
                input: parsedInput,
                activityLogId: logCtx.id
            };
            const webhookResult = await this.client.executeWebhook({
                name: executionId,
                group: { key: groupKey, maxConcurrency },
                args
            });

            if (webhookResult.isErr() && webhookResult.error.name === 'rate_limit_exceeded') {
                const error = new NangoError('webhook_rate_limit_exceeded', { rateLimit: webhookResult.error.payload });
                void logCtx.error('The webhook was not executed: this environment reached its webhook dispatch rate limit', {
                    action: webhookName,
                    connection: connection.connection_id,
                    integration: connection.provider_config_key,
                    rateLimit: webhookResult.error.payload
                });
                await logCtx.enrichOperation({ error });
                await logCtx.failed();
                span.setTag('error', error);
                return Err(error);
            }

            const res = webhookResult.mapError((err) => {
                return (
                    deserializeNangoError(err.payload) ||
                    new NangoError('webhook_script_failure', { error: err.message, ...(err.payload ? { payload: err.payload } : {}) })
                );
            });

            if (res.isErr()) {
                throw res.error;
            }

            void logCtx.info('The webhook was successfully scheduled for immediate execution', {
                action: webhookName,
                connection: connection.connection_id,
                integration: connection.provider_config_key
            });

            return res as Result<T, NangoError>;
        } catch (err) {
            let formattedError: NangoError;
            if (err instanceof NangoError) {
                formattedError = err;
            } else {
                formattedError = new NangoError('webhook_failure', { error: errorToObject(err) });
            }

            void logCtx.error('The webhook failed', {
                error: err,
                webhook: webhookName,
                connection: connection.connection_id,
                integration: connection.provider_config_key
            });
            await logCtx.enrichOperation({ error: formattedError });
            await logCtx.failed();

            errorManager.report(err, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.SYNC_CLIENT,
                environmentId: connection.environment_id,
                metadata: {
                    parentSyncName: syncConfig.sync_name,
                    webhookName,
                    connectionDetails: JSON.stringify(connection),
                    input
                }
            });

            span.setTag('error', formattedError);
            return Err(formattedError);
        } finally {
            span.finish();
        }
    }

    async triggerOnEventScript<T = unknown>({
        accountId,
        connection,
        version,
        name,
        fileLocation,
        sdkVersion,
        async,
        maxConcurrency,
        logCtx
    }: {
        accountId: number;
        connection: ConnectionJobs;
        version: string;
        name: string;
        fileLocation: string;
        sdkVersion: string | null;
        async: boolean;
        maxConcurrency: number;
        logCtx: LogContext;
    }): Promise<Result<T, NangoError>> {
        const activeSpan = tracer.scope().active();
        const spanTags = {
            'account.id': accountId,
            'onEventScript.name': name,
            'connection.id': connection.id,
            'connection.connection_id': connection.connection_id,
            'connection.provider_config_key': connection.provider_config_key,
            'connection.environment_id': connection.environment_id
        };
        const span = tracer.startSpan('execute.onEventScript', {
            tags: spanTags,
            ...(activeSpan ? { childOf: activeSpan } : {})
        });
        try {
            const groupKey = `on-event:environment:${connection.environment_id}`;
            const executionId = `${groupKey}:connection:${connection.id}:on-event-script:${name}:at:${new Date().toISOString()}:${uuid()}`;
            const args: ExecuteOnEventProps['args'] = {
                onEventName: name,
                connection: {
                    id: connection.id,
                    connection_id: connection.connection_id,
                    provider_config_key: connection.provider_config_key,
                    environment_id: connection.environment_id
                },
                version,
                activityLogId: logCtx.id,
                fileLocation,
                sdkVersion: sdkVersion
            };
            const result = await this.client.executeOnEvent({
                name: executionId,
                group: { key: groupKey, maxConcurrency },
                args,
                async
            });

            const res = result.mapError((err) => {
                return (
                    deserializeNangoError(err.payload) ||
                    new NangoError('on_event_script_failure', { error: err.message, ...(err.payload ? { payload: err.payload } : {}) })
                );
            });

            if (res.isErr()) {
                throw res.error;
            }

            const content = `Script was successfully run.`;

            void logCtx.info(content, {
                onEventScript: name,
                connection: connection.connection_id,
                integration: connection.provider_config_key
            });

            return res as Result<T, NangoError>;
        } catch (err) {
            let formattedError: NangoError;
            if (err instanceof NangoError) {
                formattedError = err;
            } else {
                formattedError = new NangoError('on_event_failure', { error: errorToObject(err) });
            }

            const content = `Script failed`;

            void logCtx.error(content, {
                error: formattedError,
                onEvent: name,
                connection: connection.connection_id,
                integration: connection.provider_config_key
            });
            await logCtx.enrichOperation({ error: formattedError });

            errorManager.report(err, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.SYNC_CLIENT,
                environmentId: connection.environment_id,
                metadata: {
                    name,
                    connectionDetails: JSON.stringify(connection)
                }
            });

            span.setTag('error', formattedError);
            return Err(formattedError);
        } finally {
            span.finish();
        }
    }

    async getOutput({
        retryKey,
        environmentId,
        errorType
    }: {
        retryKey: string;
        environmentId: number;
        errorType: 'action_script_failure' | 'function_execution_failure';
    }): Promise<Result<TaskOutput, NangoError>> {
        const res = await this.client.getOutput({
            retryKey,
            ownerKey: getEnvironmentOwnerKey(environmentId)
        });
        if (res.isErr()) {
            return Err(
                deserializeNangoError(res.error.payload) ||
                    new NangoError(errorType, {
                        error: res.error.message,
                        ...(res.error.payload ? { payload: res.error.payload } : {})
                    })
            );
        }
        return Ok(res.value);
    }

    async updateSyncFrequency({
        syncId,
        interval,
        syncName,
        environmentId,
        logCtx
    }: {
        syncId: string;
        interval: string;
        syncName: string;
        environmentId: number;
        logCtx?: LogContext;
    }): Promise<Result<void>> {
        const scheduleName = ScheduleName.get({ environmentId, syncId });

        const frequencyMs = this.getFrequencyMs(interval);
        if (frequencyMs.isErr()) {
            errorManager.report(frequencyMs.error, {
                source: ErrorSourceEnum.CUSTOMER,
                operation: LogActionEnum.SYNC_CLIENT,
                environmentId,
                metadata: {
                    syncName,
                    scheduleName,
                    interval
                }
            });
            return Err(frequencyMs.error);
        }
        const res = await this.client.updateSyncFrequency({ scheduleName, frequencyMs: frequencyMs.value });

        if (res.isErr()) {
            errorManager.report(res.error, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.SYNC_CLIENT,
                environmentId,
                metadata: {
                    syncName,
                    scheduleName,
                    interval
                }
            });
        } else {
            void logCtx?.info(`Sync frequency for "${syncName}" is ${interval}`);
        }
        return res;
    }

    async runSyncCommand({
        connectionId,
        syncId,
        syncName,
        syncVariant,
        command,
        environmentId,
        logCtx,
        initiator,
        delete_records
    }: {
        connectionId: number;
        syncId: string;
        syncName: string;
        syncVariant: string;
        command: SyncCommand;
        environmentId: number;
        logCtx: LogContext;
        initiator: string;
        delete_records?: boolean | undefined;
    }): Promise<Result<void>> {
        try {
            const cancelling = async (syncId: string): Promise<Result<void>> => {
                const syncJob = await isSyncJobRunning(syncId);
                if (!syncJob || !syncJob?.run_id) {
                    return Err(`Sync job not found for syncId: ${syncId}`);
                }
                await updateSyncJobStatus(syncJob.id, SyncStatus.STOPPED);
                await this.client.cancel({ taskId: syncJob?.run_id, reason: initiator });
                return Ok(undefined);
            };

            const scheduleName = ScheduleName.get({ environmentId, syncId });
            let res: Result<void>;
            switch (command) {
                case SyncCommand.CANCEL:
                    res = await cancelling(syncId);
                    break;
                case SyncCommand.PAUSE:
                    res = await this.client.pauseSync({ scheduleName });
                    break;

                case SyncCommand.UNPAUSE:
                    res = await this.client.unpauseSync({ scheduleName });
                    break;
                case SyncCommand.RUN:
                    res = await this.client.executeSync({ scheduleName, extra: { emptyCache: false } });
                    break;
                case SyncCommand.RUN_FULL: {
                    await cancelling(syncId);

                    await clearLastSyncDate(syncId);
                    // Delete all checkpoint (including the trackDeletes ones)
                    const deletedCheckpoints = await hardDeleteCheckpoints(db.knex, {
                        environmentId,
                        connectionId,
                        keyPrefix: getCheckpointKey({ type: 'sync', name: syncName, variant: syncVariant })
                    });
                    if (deletedCheckpoints.isErr()) {
                        return Err(deletedCheckpoints.error);
                    }

                    res = await this.client.executeSync({ scheduleName, extra: { emptyCache: delete_records || false } });
                    break;
                }
            }
            if (res.isErr()) {
                void logCtx.error(`Sync command '${command}' failed`, { error: res.error, command });
            }
            return res;
        } catch (err) {
            void logCtx.error(`Sync command '${command}' failed`, { error: err, command });

            return Err(err as Error);
        }
    }

    async deleteSync({ syncId, environmentId }: { syncId: string; environmentId: number }): Promise<Result<void>> {
        const res = await this.client.deleteSync({ scheduleName: `environment:${environmentId}:sync:${syncId}` });
        if (res.isErr()) {
            errorManager.report(res.error, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.SYNC,
                environmentId,
                metadata: { syncId, environmentId }
            });
        }
        return res;
    }

    /**
     * Unschedule many syncs of one environment in a single call — used to stop a deleted function's syncs
     * in batches instead of one orchestrator round-trip per sync.
     */
    async deleteSyncs({ syncIds, environmentId }: { syncIds: string[]; environmentId: number }): Promise<Result<void>> {
        const scheduleNames = syncIds.map((syncId) => ScheduleName.get({ environmentId, syncId }));
        const res = await this.client.deleteSyncs({ scheduleNames });
        if (res.isErr()) {
            errorManager.report(res.error, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.SYNC,
                environmentId,
                metadata: { environmentId, syncCount: syncIds.length }
            });
        }
        return res;
    }
    async pauseSync({ syncId, environmentId }: { syncId: string; environmentId: number }): Promise<Result<void>> {
        const res = await this.client.pauseSync({ scheduleName: `environment:${environmentId}:sync:${syncId}` });
        if (res.isErr()) {
            errorManager.report(res.error, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.SYNC,
                environmentId,
                metadata: { syncId, environmentId }
            });
        }
        return res;
    }

    async unpauseSync({
        syncId,
        environmentId,
        preserveIfPaused
    }: {
        syncId: string;
        environmentId: number;
        /** Leave the sync paused instead of resuming it if it's currently paused. Defaults to false (always resume). */
        preserveIfPaused?: boolean;
    }): Promise<Result<void>> {
        const res = await this.client.unpauseSync({ scheduleName: `environment:${environmentId}:sync:${syncId}`, preserveIfPaused });
        if (res.isErr()) {
            errorManager.report(res.error, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.SYNC,
                environmentId,
                metadata: { syncId, environmentId }
            });
        }
        return res;
    }

    async scheduleSync({
        nangoConnection,
        sync,
        providerConfig,
        syncName,
        syncVariant,
        syncData,
        logContextGetter,
        debug = false
    }: {
        nangoConnection: ConnectionInternal;
        sync: Sync;
        providerConfig: ProviderConfig;
        syncName: string;
        syncVariant: string;
        syncData: Pick<NangoIntegrationData, 'runs' | 'auto_start'>;
        logContextGetter: LogContextGetter;
        debug?: boolean;
    }): Promise<Result<void>> {
        let logCtx: LogContextOrigin | undefined;

        try {
            const syncConfig = await getSyncConfigRaw({
                environmentId: nangoConnection.environment_id,
                config_id: providerConfig.id!,
                name: syncName,
                isAction: false
            });
            if (!syncConfig) {
                throw new Error(`Sync not found: ${sync.id}`);
            }
            if (!syncConfig.enabled) {
                throw new Error(`Sync is disabled: ${sync.id}`);
            }

            const { account, environment } = (await accountService.getAccountContext({ environmentId: nangoConnection.environment_id }))!;

            logCtx = await logContextGetter.create(
                { operation: { type: 'sync', action: 'init' } },
                {
                    account,
                    environment,
                    integration: { id: providerConfig.id!, name: providerConfig.unique_key, provider: providerConfig.provider },
                    connection: { id: nangoConnection.id, name: nangoConnection.connection_id },
                    syncConfig: { id: syncConfig.id, name: syncConfig.sync_name }
                }
            );

            const frequencyMs = this.getFrequencyMs(syncData.runs!);

            if (frequencyMs.isErr()) {
                const content = `The sync was not scheduled due to an error with the sync interval "${syncData.runs}": ${frequencyMs.error.message}`;
                void logCtx.error('The sync was not created or started due to an error with the sync interval', {
                    error: frequencyMs.error,
                    runs: syncData.runs
                });
                await logCtx.failed();

                errorManager.report(content, {
                    source: ErrorSourceEnum.CUSTOMER,
                    operation: LogActionEnum.SYNC_CLIENT,
                    environmentId: nangoConnection.environment_id,
                    metadata: {
                        connectionDetails: nangoConnection,
                        providerConfig,
                        syncName,
                        syncVariant,
                        sync,
                        syncData
                    }
                });

                return Err(frequencyMs.error);
            }

            const schedule = await this.client.recurring({
                name: ScheduleName.get({ environmentId: nangoConnection.environment_id, syncId: sync.id }),
                state: syncData.auto_start ? 'STARTED' : 'PAUSED',
                frequencyMs: frequencyMs.value,
                group: {
                    key: `sync:environment:${nangoConnection.environment_id}`,
                    maxConcurrency: 0
                },
                retry: { max: 0 },
                timeoutSettingsInSecs: {
                    createdToStarted: 60 * 60, // 1 hour
                    startedToCompleted: 60 * 60 * 24, // 1 day
                    heartbeat: 5 * 60 // 5 minutes
                },
                startsAt: new Date(),
                args: {
                    type: 'sync',
                    syncId: sync.id,
                    syncName,
                    syncVariant,
                    debug,
                    connection: {
                        id: nangoConnection.id,
                        provider_config_key: nangoConnection.provider_config_key,
                        environment_id: nangoConnection.environment_id,
                        connection_id: nangoConnection.connection_id
                    }
                }
            });

            if (schedule.isErr()) {
                throw schedule.error;
            }

            void logCtx.info('Scheduled successfully', { runs: syncData.runs });
            await logCtx.success();
            return Ok(undefined);
        } catch (err) {
            errorManager.report(err, {
                source: ErrorSourceEnum.PLATFORM,
                operation: LogActionEnum.SYNC_CLIENT,
                environmentId: nangoConnection.environment_id,
                metadata: {
                    syncName,
                    syncVariant,
                    connectionDetails: JSON.stringify(nangoConnection),
                    syncId: sync.id,
                    providerConfig,
                    syncData: JSON.stringify(syncData)
                }
            });
            if (logCtx) {
                void logCtx.error('Failed to init sync', { error: err });
                await logCtx.failed();
            }
            return Err(new Error('Failed to schedule sync', { cause: err }));
        }
    }

    async scheduleFunctions(
        functions: {
            environmentId: number;
            instance: DBFunctionInstance;
            functionUuid: string;
            connection: Pick<DBConnection, 'id' | 'connection_id' | 'provider_config_key' | 'environment_id'>;
            frequencyFallback: string;
        }[]
    ): Promise<Result<void>> {
        try {
            const schedules: RecurringProps[] = [];
            for (const { instance, functionUuid, connection, environmentId, frequencyFallback } of functions) {
                const frequencyMs = this.getFrequencyMs(instance.frequency || frequencyFallback);
                if (frequencyMs.isErr()) {
                    return Err(frequencyMs.error);
                }
                schedules.push({
                    name: FunctionScheduleId.get({ environmentId, id: instance.id }),
                    state: 'STARTED',
                    frequencyMs: frequencyMs.value,
                    group: {
                        key: `function:scheduled:environment:${environmentId}`,
                        maxConcurrency: 0
                    },
                    retry: { max: 0 },
                    timeoutSettingsInSecs: {
                        createdToStarted: 60 * 60, // 1 hour
                        startedToCompleted: 60 * 60 * 24, // 1 day
                        heartbeat: 5 * 60 // 5 minutes
                    },
                    startsAt: new Date(),
                    args: {
                        type: 'function',
                        functionUuid,
                        connection: {
                            id: connection.id,
                            connection_id: connection.connection_id,
                            provider_config_key: connection.provider_config_key,
                            environment_id: connection.environment_id
                        },
                        variant: instance.variant,
                        trigger: {
                            kind: 'schedule',
                            input: null,
                            connection: { connectionId: connection.connection_id, integrationId: connection.provider_config_key }
                        },
                        async: true
                    }
                });
            }
            for (let offset = 0; offset < schedules.length; offset += 1000) {
                const result = await this.client.recurring(schedules.slice(offset, offset + 1000));
                if (result.isErr()) {
                    return Err(new Error('Failed to schedule functions', { cause: result.error }));
                }
            }
        } catch (err) {
            return Err(new Error('Failed to schedule functions', { cause: err }));
        }
        return Ok(undefined);
    }

    async deleteFunctionSchedules({ environmentId, instanceIds }: { environmentId: number; instanceIds: number[] }): Promise<Result<void>> {
        const result = await this.client.deleteSchedules({ scheduleNames: instanceIds.map((id) => FunctionScheduleId.get({ environmentId, id })) });
        return result.isErr() ? Err(new Error('Failed to delete function schedules', { cause: result.error })) : Ok(undefined);
    }

    private getFrequencyMs(runs: string): Result<number> {
        const res = getFrequencyMs(runs);

        if (res.isErr()) {
            return Err(new NangoError('sync_interval_invalid'));
        }

        if (res.value < MIN_SYNC_FREQUENCY_MS) {
            const error = new NangoError('sync_interval_too_short');
            return Err(error);
        }

        return res;
    }
}

function getEnvironmentOwnerKey(environmentId: number): string {
    return `environment:${environmentId}`;
}
