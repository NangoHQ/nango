import type { PostImmediate } from '../routes/v1/postImmediate.js';
import type { RecurringEntry } from '../routes/v1/postRecurring.js';
import type { PostScheduleRun } from '../routes/v1/schedules/postRun.js';
import type { ScheduleState, TaskDebounceOptions, TaskState } from '@nangohq/scheduler';
import type { ConnectionJobs, DBConnection, FunctionTrigger } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { JsonValue, SetOptional } from 'type-fest';

export type ImmediateProps = PostImmediate['Body'];
export type RecurringProps = RecurringEntry;

interface SyncArgs {
    syncId: string;
    syncName: string;
    syncVariant: string;
    debug: boolean;
    connection: ConnectionJobs;
}
interface SyncExecutionArgs {
    emptyCache: boolean;
}
interface AbortArgs {
    abortedTask: {
        id: string;
        state: TaskState;
    };
    reason: string;
    connection: ConnectionJobs;
}
interface ActionArgs {
    actionName: string;
    connection: ConnectionJobs;
    activityLogId: string;
    input: JsonValue;
    async: boolean;
}
interface WebhookArgs {
    webhookName: string;
    parentSyncName: string;
    connection: ConnectionJobs;
    activityLogId: string;
    input: JsonValue;
}

interface OnEventArgs {
    onEventName: string;
    connection: ConnectionJobs;
    version: string;
    fileLocation: string;
    activityLogId: string;
    sdkVersion: string | null;
}

interface FunctionArgs {
    functionUuid: string;
    connection: Pick<DBConnection, 'id' | 'connection_id' | 'provider_config_key' | 'environment_id'>;
    activityLogId?: string;
    variant?: string;
    trigger: FunctionTrigger;
    async: boolean;
}
export type SchedulesReturn = Result<OrchestratorSchedule[]>;
export type VoidReturn = Result<void, ClientError>;
export type ExecuteProps = SetOptional<Omit<ImmediateProps, 'debounce'>, 'retry' | 'timeoutSettingsInSecs'>;
export type ExecuteReturn = Result<JsonValue, ClientError>;
export type TaskOutput = { state: 'not_found' | 'in_progress' } | { state: 'done'; output: JsonValue };
export type GetOutputReturn = Result<TaskOutput, ClientError>;
export type ExecuteAsyncReturn = Result<{ taskId: string; retryKey: string }, ClientError>;
// A debounced call returns the result of the task that holds the key, so it is synchronous and has no retries.
type DebounceProps<TArgs extends { async: boolean }> =
    | { debounce?: undefined; args: TArgs }
    | { debounce: TaskDebounceOptions; retry?: undefined; args: TArgs & { async: false } };
export type ExecuteActionProps = Omit<ExecuteProps, 'args'> & DebounceProps<ActionArgs>;
export type ExecuteActionAsyncProps = Omit<ExecuteProps, 'args'> & { args: ActionArgs };
export type ExecuteAndWaitReturn = Result<{ output: JsonValue; debounced: boolean; completedAt: string }, ClientError>;
export type ExecuteActionReturn = ExecuteAndWaitReturn;
export type ExecuteWebhookProps = Omit<ExecuteProps, 'args'> & { args: WebhookArgs };
export type ExecuteOnEventProps = Omit<ExecuteProps, 'args'> & { args: OnEventArgs };
export type ExecuteFunctionProps = Omit<ExecuteProps, 'args'> & DebounceProps<FunctionArgs>;
export type ExecuteFunctionBatchProps = Omit<ExecuteProps, 'args'> & { args: FunctionArgs & { async: true } }; // forcing async to true for batch execution
export type ExecuteFunctionReturn = Result<
    { kind: 'completed'; output: JsonValue; debounced: boolean; completedAt: string } | { kind: 'scheduled'; taskId: string; retryKey: string },
    ClientError
>;
export type ExecuteSyncProps = PostScheduleRun['Body'];

export interface OrchestratorSchedule {
    id: string;
    name: string;
    frequencyMs: number;
    state: ScheduleState;
    nextDueDate: Date | null;
}

export type OrchestratorTask = TaskSync | TaskSyncAbort | TaskAction | TaskWebhook | TaskOnEvent | TaskAbort | TaskFunction;

interface TaskCommonFields {
    id: string;
    name: string;
    groupKey: string;
    groupMaxConcurrency: number;
    state: TaskState;
    attempt: number;
    attemptMax: number;
    ownerKey: string | null;
    retryKey: string | null;
    heartbeatTimeoutSecs: number;
}
interface TaskCommon extends TaskCommonFields {
    isSync(this: OrchestratorTask): this is TaskSync;
    isWebhook(this: OrchestratorTask): this is TaskWebhook;
    isAction(this: OrchestratorTask): this is TaskAction;
    isOnEvent(this: OrchestratorTask): this is TaskOnEvent;
    isSyncAbort(this: OrchestratorTask): this is TaskSyncAbort;
    isAbort(this: OrchestratorTask): this is TaskAbort;
    isFunction(this: OrchestratorTask): this is TaskFunction;
}
export interface TaskAbort extends TaskCommon, AbortArgs {}
export function TaskAbort(props: TaskCommonFields & AbortArgs): TaskAbort {
    return {
        id: props.id,
        abortedTask: props.abortedTask,
        name: props.name,
        state: props.state,
        retryKey: props.retryKey,
        attempt: props.attempt,
        attemptMax: props.attemptMax,
        connection: props.connection,
        groupKey: props.groupKey,
        groupMaxConcurrency: props.groupMaxConcurrency,
        reason: props.reason,
        ownerKey: props.ownerKey,
        heartbeatTimeoutSecs: props.heartbeatTimeoutSecs,
        isSync: (): this is TaskSync => false,
        isWebhook: (): this is TaskWebhook => false,
        isAction: (): this is TaskAction => false,
        isOnEvent: (): this is TaskOnEvent => false,
        isSyncAbort: (): this is TaskSyncAbort => false,
        isAbort: (): this is TaskAbort => true,
        isFunction: (): this is TaskFunction => false
    };
}

export interface TaskSync extends TaskCommon, SyncArgs, SyncExecutionArgs {}
export function TaskSync(props: TaskCommonFields & SyncArgs & SyncExecutionArgs): TaskSync {
    return {
        id: props.id,
        name: props.name,
        state: props.state,
        retryKey: props.retryKey,
        attempt: props.attempt,
        attemptMax: props.attemptMax,
        syncId: props.syncId,
        syncName: props.syncName,
        syncVariant: props.syncVariant,
        debug: props.debug,
        connection: props.connection,
        groupKey: props.groupKey,
        groupMaxConcurrency: props.groupMaxConcurrency,
        ownerKey: props.ownerKey,
        heartbeatTimeoutSecs: props.heartbeatTimeoutSecs,
        emptyCache: props.emptyCache,
        isSync: (): this is TaskSync => true,
        isWebhook: (): this is TaskWebhook => false,
        isAction: (): this is TaskAction => false,
        isOnEvent: (): this is TaskOnEvent => false,
        isSyncAbort: (): this is TaskSyncAbort => false,
        isAbort: (): this is TaskAbort => false,
        isFunction: (): this is TaskFunction => false
    };
}

export interface TaskSyncAbort extends TaskCommon, SyncArgs, AbortArgs {}
export function TaskSyncAbort(props: TaskCommonFields & SyncArgs & AbortArgs): TaskSyncAbort {
    return {
        id: props.id,
        abortedTask: props.abortedTask,
        name: props.name,
        state: props.state,
        retryKey: props.retryKey,
        attempt: props.attempt,
        attemptMax: props.attemptMax,
        syncId: props.syncId,
        syncName: props.syncName,
        syncVariant: props.syncVariant,
        debug: props.debug,
        connection: props.connection,
        groupKey: props.groupKey,
        groupMaxConcurrency: props.groupMaxConcurrency,
        reason: props.reason,
        ownerKey: props.ownerKey,
        heartbeatTimeoutSecs: props.heartbeatTimeoutSecs,
        isSync: (): this is TaskSync => false,
        isWebhook: (): this is TaskWebhook => false,
        isAction: (): this is TaskAction => false,
        isOnEvent: (): this is TaskOnEvent => false,
        isSyncAbort: (): this is TaskSyncAbort => true,
        isAbort: (): this is TaskAbort => false,
        isFunction: (): this is TaskFunction => false
    };
}

export interface TaskAction extends TaskCommon, ActionArgs {}
export function TaskAction(props: TaskCommonFields & ActionArgs): TaskAction {
    return {
        id: props.id,
        name: props.name,
        state: props.state,
        attempt: props.attempt,
        retryKey: props.retryKey,
        attemptMax: props.attemptMax,
        actionName: props.actionName,
        connection: props.connection,
        activityLogId: props.activityLogId,
        input: props.input,
        groupKey: props.groupKey,
        groupMaxConcurrency: props.groupMaxConcurrency,
        ownerKey: props.ownerKey,
        async: props.async,
        heartbeatTimeoutSecs: props.heartbeatTimeoutSecs,
        isSync: (): this is TaskSync => false,
        isWebhook: (): this is TaskWebhook => false,
        isAction: (): this is TaskAction => true,
        isOnEvent: (): this is TaskOnEvent => false,
        isSyncAbort: (): this is TaskSyncAbort => false,
        isAbort: (): this is TaskAbort => false,
        isFunction: (): this is TaskFunction => false
    };
}

export interface TaskWebhook extends TaskCommon, WebhookArgs {}
export function TaskWebhook(props: TaskCommonFields & WebhookArgs): TaskWebhook {
    return {
        id: props.id,
        name: props.name,
        state: props.state,
        retryKey: props.retryKey,
        attempt: props.attempt,
        attemptMax: props.attemptMax,
        webhookName: props.webhookName,
        parentSyncName: props.parentSyncName,
        connection: props.connection,
        activityLogId: props.activityLogId,
        input: props.input,
        groupKey: props.groupKey,
        groupMaxConcurrency: props.groupMaxConcurrency,
        ownerKey: props.ownerKey,
        heartbeatTimeoutSecs: props.heartbeatTimeoutSecs,
        isSync: (): this is TaskSync => false,
        isWebhook: (): this is TaskWebhook => true,
        isAction: (): this is TaskAction => false,
        isOnEvent: (): this is TaskOnEvent => false,
        isSyncAbort: (): this is TaskSyncAbort => false,
        isAbort: (): this is TaskAbort => false,
        isFunction: (): this is TaskFunction => false
    };
}

export interface TaskOnEvent extends TaskCommon, OnEventArgs {}
export function TaskOnEvent(props: TaskCommonFields & OnEventArgs): TaskOnEvent {
    return {
        id: props.id,
        state: props.state,
        name: props.name,
        retryKey: props.retryKey,
        attempt: props.attempt,
        attemptMax: props.attemptMax,
        onEventName: props.onEventName,
        version: props.version,
        connection: props.connection,
        fileLocation: props.fileLocation,
        sdkVersion: props.sdkVersion,
        activityLogId: props.activityLogId,
        groupKey: props.groupKey,
        groupMaxConcurrency: props.groupMaxConcurrency,
        ownerKey: props.ownerKey,
        heartbeatTimeoutSecs: props.heartbeatTimeoutSecs,
        isSync: (): this is TaskSync => false,
        isWebhook: (): this is TaskWebhook => false,
        isAction: (): this is TaskAction => false,
        isOnEvent: (): this is TaskOnEvent => true,
        isSyncAbort: (): this is TaskSyncAbort => false,
        isAbort: (): this is TaskAbort => false,
        isFunction: (): this is TaskFunction => false
    };
}

export interface TaskFunction extends TaskCommon, FunctionArgs {}
export function TaskFunction(props: TaskCommonFields & FunctionArgs): TaskFunction {
    return {
        id: props.id,
        name: props.name,
        state: props.state,
        attempt: props.attempt,
        retryKey: props.retryKey,
        attemptMax: props.attemptMax,
        functionUuid: props.functionUuid,
        ...(props.variant !== undefined && { variant: props.variant }),
        connection: props.connection,
        ...(props.activityLogId !== undefined && { activityLogId: props.activityLogId }),
        trigger: props.trigger,
        groupKey: props.groupKey,
        groupMaxConcurrency: props.groupMaxConcurrency,
        ownerKey: props.ownerKey,
        async: props.async,
        heartbeatTimeoutSecs: props.heartbeatTimeoutSecs,
        isSync: (): this is TaskSync => false,
        isWebhook: (): this is TaskWebhook => false,
        isAction: (): this is TaskAction => false,
        isOnEvent: (): this is TaskOnEvent => false,
        isSyncAbort: (): this is TaskSyncAbort => false,
        isAbort: (): this is TaskAbort => false,
        isFunction: (): this is TaskFunction => true
    };
}

export interface ClientError extends Error {
    name: string;
    payload: JsonValue;
    additional_properties?: Record<string, JsonValue>;
    // Set on the errors of a synchronous execution. True when the task was created by an earlier call with the same debounce key.
    debounced?: boolean;
    // When the task ended, for an error that is the outcome of a task.
    completedAt?: string;
}
