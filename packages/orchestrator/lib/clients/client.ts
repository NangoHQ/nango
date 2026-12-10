import { INTERNAL_SERVICE_AUDIENCE_ORCHESTRATOR, INTERNAL_SERVICE_TOKEN_TTL_SECS, internalRouteFetch, mint, signerForService } from '@nangohq/internal-auth';
import { Err, getLogger, Ok, retry } from '@nangohq/utils';

import { envs } from '../env.js';
import { route as postDequeueRoute } from '../routes/v1/postDequeue.js';
import { route as postImmediateRoute } from '../routes/v1/postImmediate.js';
import { route as postImmediateBatchRoute } from '../routes/v1/postImmediateBatch.js';
import { route as postRecurringRoute } from '../routes/v1/postRecurring.js';
import { route as putRecurringRoute } from '../routes/v1/putRecurring.js';
import { route as putRecurringStatesRoute } from '../routes/v1/putRecurringStates.js';
import { route as getRetryOutputRoute } from '../routes/v1/retries/retryKey/getOutput.js';
import { route as postScheduleRunRoute } from '../routes/v1/schedules/postRun.js';
import { route as postSchedulesSearchRoute } from '../routes/v1/schedules/postSearch.js';
import { route as postTasksSearchRoute } from '../routes/v1/tasks/postSearch.js';
import { route as putTaskRoute } from '../routes/v1/tasks/putTaskId.js';
import { route as getOutputRoute } from '../routes/v1/tasks/taskId/getOutput.js';
import { route as postHeartbeatRoute } from '../routes/v1/tasks/taskId/postHeartbeat.js';
import { validateSchedule, validateTask } from './validate.js';

import type { PostImmediate } from '../routes/v1/postImmediate.js';
import type {
    ClientError,
    ExecuteActionProps,
    ExecuteActionReturn,
    ExecuteAndWaitReturn,
    ExecuteAsyncReturn,
    ExecuteFunctionBatchProps,
    ExecuteFunctionProps,
    ExecuteFunctionReturn,
    ExecuteOnEventProps,
    ExecuteProps,
    ExecuteReturn,
    ExecuteSyncProps,
    ExecuteWebhookProps,
    GetOutputReturn,
    ImmediateProps,
    OrchestratorTask,
    RecurringProps,
    SchedulesReturn,
    VoidReturn
} from './types.js';
import type { MintSigner } from '@nangohq/internal-auth';
import type { TaskDebounceOptions } from '@nangohq/scheduler';
import type { Endpoint } from '@nangohq/types';
import type { Result, RetryConfig, Route } from '@nangohq/utils';
import type { JsonValue } from 'type-fest';

const logger = getLogger('orchestrator.client');

/** Re-mint this long before `exp` so an in-flight request does not present a token that expires mid-flight. */
const SERVICE_TOKEN_REFRESH_SKEW_SECS = 60;

export type OrchestratorCaller = 'server' | 'jobs';

interface CachedServiceToken {
    token: string;
    refreshAtMs: number;
}

/** Shared across client instances. The server constructs a new client for many calls. */
const serviceTokenCache = new Map<string, CachedServiceToken>();

function serviceTokenCacheKey(signer: MintSigner): string {
    return `${signer.iss}\0${signer.kid}\0${signer.privateKey}`;
}

export class OrchestratorClient {
    private baseUrl: string;
    private service: OrchestratorCaller | undefined;

    constructor({ baseUrl, service }: { baseUrl: string; service?: OrchestratorCaller }) {
        this.baseUrl = baseUrl;
        this.service = service;
    }

    private async authorizationToken(): Promise<string | null | undefined> {
        const signer = this.service ? signerForService(this.service, envs) : null;
        return signer ? this.serviceToken(signer) : envs.NANGO_INTERNAL_AUTH_TOKEN;
    }

    private async serviceToken(signer: MintSigner): Promise<string> {
        const now = Date.now();
        const cacheKey = serviceTokenCacheKey(signer);
        const cached = serviceTokenCache.get(cacheKey);
        if (cached && now < cached.refreshAtMs) {
            return cached.token;
        }
        const token = await mint(signer, {
            sub: signer.iss,
            aud: INTERNAL_SERVICE_AUDIENCE_ORCHESTRATOR,
            ttlSecs: INTERNAL_SERVICE_TOKEN_TTL_SECS
        });
        serviceTokenCache.set(cacheKey, { token, refreshAtMs: now + (INTERNAL_SERVICE_TOKEN_TTL_SECS - SERVICE_TOKEN_REFRESH_SKEW_SECS) * 1000 });
        return token;
    }

    private routeFetch<E extends Endpoint<any>>(
        route: Route<E>,
        config?: {
            timeoutMs?: number;
            retryConfig?: RetryConfig<E['Reply']>;
        }
    ): (props: { query?: E['Querystring']; body?: E['Body']; params?: E['Params'] }) => Promise<E['Reply']> {
        return (props) => {
            const fetch = async () => {
                return await internalRouteFetch(this.baseUrl, route, { timeoutMs: config?.timeoutMs, token: await this.authorizationToken() })(props);
            };
            const retryConfig: RetryConfig<E['Reply']> = config?.retryConfig || {
                maxAttempts: 3,
                maxWaitMs: Infinity,
                delayMs: 50,
                retryIf: (res) => 'error' in res
            };
            return retry(fetch, retryConfig);
        };
    }

    public async immediate(props: ImmediateProps): Promise<Result<PostImmediate['Success'], ClientError>> {
        const res = await this.routeFetch(
            postImmediateRoute,
            props.rateLimitKey
                ? { retryConfig: { maxAttempts: 1, maxWaitMs: Infinity, delayMs: 0, retryIf: () => false } }
                : {
                      retryConfig: {
                          maxAttempts: 3,
                          maxWaitMs: Infinity,
                          delayMs: 50,
                          retryIf: (res) => 'error' in res && getErrorMessageForCode(res.error.payload, 'task_cap_exceeded') === null
                      }
                  }
        )({ body: props });
        if ('error' in res) {
            const rateLimit = getErrorForCode(res.error.payload, 'rate_limit_exceeded');
            if (rateLimit) {
                return Err({ name: 'rate_limit_exceeded', message: rateLimit.message, payload: rateLimit.payload });
            }
            const duplicateMessage = getErrorMessageForCode(res.error.payload, 'duplicate_task_name');
            if (duplicateMessage !== null) {
                return Err({
                    name: 'duplicate_task_name',
                    message: duplicateMessage || 'Task with this name already exists',
                    payload: {}
                });
            }
            const taskCapMessage = getErrorMessageForCode(res.error.payload, 'task_cap_exceeded');
            if (taskCapMessage !== null) {
                return Err({
                    name: 'task_cap_exceeded',
                    message: taskCapMessage || 'Task cap exceeded',
                    payload: {}
                });
            }

            const { rateLimitKey, debounce, ...errorProps } = props;
            return Err({
                name: res.error.code,
                message: res.error.message || `Error scheduling immediate task`,
                payload: {
                    ...errorProps,
                    ...(rateLimitKey ? { rateLimitKey } : {}),
                    ...(debounce ? { debounce: { ...debounce } } : {}),
                    response: res.error.payload as any
                }
            });
        } else {
            return Ok(res);
        }
    }

    public async recurring(props: RecurringProps): Promise<Result<{ scheduleId: string }, ClientError>>;
    public async recurring(props: RecurringProps[]): Promise<Result<{ scheduleIds: string[] }, ClientError>>;
    public async recurring(props: RecurringProps | RecurringProps[]): Promise<Result<{ scheduleId: string } | { scheduleIds: string[] }, ClientError>> {
        const res = await this.routeFetch(postRecurringRoute)({ body: props });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || 'Error creating recurring schedules',
                payload: { response: res.error.payload as any }
            });
        }
        return Ok(res);
    }

    public async pauseSync({ scheduleName }: { scheduleName: string }): Promise<VoidReturn> {
        return this.setSyncState({ scheduleName, state: 'PAUSED' });
    }

    public async deleteSchedules({ scheduleNames }: { scheduleNames: string[] }): Promise<VoidReturn> {
        for (let offset = 0; offset < scheduleNames.length; offset += 1000) {
            const result = await this.setSyncStates({ scheduleNames: scheduleNames.slice(offset, offset + 1000), state: 'DELETED' });
            if (result.isErr()) {
                return result;
            }
        }
        return Ok(undefined);
    }

    public async unpauseSync({ scheduleName, preserveIfPaused }: { scheduleName: string; preserveIfPaused?: boolean | undefined }): Promise<VoidReturn> {
        return this.setSyncState({ scheduleName, state: 'STARTED', preserveIfPaused });
    }

    public async deleteSync({ scheduleName }: { scheduleName: string }): Promise<VoidReturn> {
        return this.setSyncState({ scheduleName, state: 'DELETED' });
    }

    public async deleteSyncs({ scheduleNames }: { scheduleNames: string[] }): Promise<VoidReturn> {
        return this.deleteSchedules({ scheduleNames });
    }

    private async setSyncStates({ scheduleNames, state }: { scheduleNames: string[]; state: 'STARTED' | 'PAUSED' | 'DELETED' }): Promise<VoidReturn> {
        const res = await this.routeFetch(putRecurringStatesRoute)({
            body: { names: scheduleNames, state }
        });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error setting schedule states`,
                payload: { scheduleNames, state, response: res.error.payload as any }
            });
        } else {
            return Ok(undefined);
        }
    }

    private async setSyncState({
        scheduleName,
        state,
        preserveIfPaused
    }: {
        scheduleName: string;
        state: 'STARTED' | 'PAUSED' | 'DELETED';
        preserveIfPaused?: boolean | undefined;
    }): Promise<VoidReturn> {
        const res = await this.routeFetch(putRecurringRoute)({
            body: { schedule: { name: scheduleName, state, ...(preserveIfPaused && { preserveIfPaused }) } }
        });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error setting schedule state`,
                payload: { scheduleName, state, response: res.error.payload as any }
            });
        } else {
            return Ok(undefined);
        }
    }

    public async updateSyncFrequency({ scheduleName, frequencyMs }: { scheduleName: string; frequencyMs: number }): Promise<VoidReturn> {
        const res = await this.routeFetch(putRecurringRoute)({
            body: { schedule: { name: scheduleName, frequencyMs } }
        });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error updating schedule frequency`,
                payload: { scheduleName, frequencyMs, response: res.error.payload as any }
            });
        } else {
            return Ok(undefined);
        }
    }

    public async executeSync(props: ExecuteSyncProps): Promise<VoidReturn> {
        const res = await this.routeFetch(postScheduleRunRoute, {
            // A schedule that already has an active task or is being mutated is a terminal answer, not a transient failure
            retryConfig: {
                maxAttempts: 3,
                maxWaitMs: Infinity,
                delayMs: 50,
                retryIf: (res) =>
                    'error' in res &&
                    getErrorMessageForCode(res.error.payload, 'schedule_task_already_running') === null &&
                    getErrorMessageForCode(res.error.payload, 'schedule_locked') === null
            }
        })({
            body: {
                scheduleName: props.scheduleName,
                extra: props.extra
            }
        });
        if ('error' in res) {
            const alreadyRunning = getErrorMessageForCode(res.error.payload, 'schedule_task_already_running');
            if (alreadyRunning !== null) {
                return Err({
                    name: 'schedule_task_already_running',
                    message: alreadyRunning || 'A task for this schedule is already running',
                    payload: {}
                });
            }

            const locked = getErrorMessageForCode(res.error.payload, 'schedule_locked');
            if (locked !== null) {
                return Err({
                    name: 'schedule_locked',
                    message: locked || 'Schedule is being mutated by another operation',
                    payload: {}
                });
            }

            return Err({
                name: res.error.code,
                message: res.error.message || `Error creating recurring schedule`,
                payload: { ...props, response: res.error.payload as any }
            });
        } else {
            return Ok(undefined);
        }
    }

    private async immediateAndWait(props: ExecuteProps & { debounce?: TaskDebounceOptions | undefined }): Promise<ExecuteAndWaitReturn> {
        const scheduleProps = {
            retry: { count: 0, max: 0 },
            timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
            ...props
        } as ImmediateProps;
        const res = await this.immediate(scheduleProps);
        if (res.isErr()) {
            return Err(res.error);
        }
        const { taskId, debounced } = res.value;
        const retryUntil = Date.now() + (scheduleProps.timeoutSettingsInSecs.createdToStarted + scheduleProps.timeoutSettingsInSecs.startedToCompleted) * 1000;
        const getOutput = await this.routeFetch(getOutputRoute, {
            retryConfig: {
                maxAttempts: 1000,
                maxWaitMs: Infinity,
                delayMs: 100,
                retryIf: (res) => 'error' in res && Date.now() < retryUntil
            }
        })({ params: { taskId }, query: { longPolling: 30_000 } });

        if ('error' in getOutput) {
            return Err({
                name: getOutput.error.code,
                message: getOutput.error.message || `Error fetching task '${taskId}' output`,
                payload: { response: getOutput.error.payload as any },
                debounced
            });
        } else {
            switch (getOutput.state) {
                case 'CREATED':
                case 'STARTED':
                    return Err({
                        name: 'task_in_progress_error',
                        message: `Task ${taskId} is in progress`,
                        payload: getOutput.output,
                        debounced
                    });
                case 'SUCCEEDED':
                    return Ok({ output: getOutput.output, debounced, completedAt: getOutput.lastStateTransitionAt });
                case 'FAILED':
                    return Err({
                        name: 'task_failed_error',
                        message: `Task ${taskId} failed`,
                        payload: getOutput.output,
                        debounced,
                        completedAt: getOutput.lastStateTransitionAt
                    });
                case 'EXPIRED':
                    return Err({
                        name: 'task_expired_error',
                        message: `Task ${taskId} expired`,
                        payload: getOutput.output,
                        debounced,
                        completedAt: getOutput.lastStateTransitionAt
                    });
                case 'CANCELLED':
                    return Err({
                        name: 'task_cancelled_error',
                        message: `Task ${taskId} cancelled`,
                        payload: getOutput.output,
                        debounced,
                        completedAt: getOutput.lastStateTransitionAt
                    });
            }
        }
    }

    public async executeAction(props: ExecuteActionProps): Promise<ExecuteActionReturn> {
        const notSupported = debounceNotSupported({ debounce: props.debounce, async: props.args.async, retryMax: props.retry?.max });
        if (notSupported) {
            return Err(notSupported);
        }
        const { args, ...rest } = props;
        const schedulingProps = {
            ...rest,
            timeoutSettingsInSecs: {
                createdToStarted: 30,
                startedToCompleted: 15 * 60,
                heartbeat: 5 * 60
            },
            args: {
                ...args,
                type: 'action' as const
            }
        };
        return this.immediateAndWait(schedulingProps);
    }

    public async executeActionAsync(props: ExecuteActionProps): Promise<ExecuteAsyncReturn> {
        const notSupported = debounceNotSupported({ debounce: props.debounce, async: true, retryMax: props.retry?.max });
        if (notSupported) {
            return Err(notSupported);
        }
        const { args, ...rest } = props;
        const schedulingProps: ImmediateProps = {
            ...rest,
            retry: { count: props.retry?.count || 0, max: props.retry?.max || 0 },
            timeoutSettingsInSecs: {
                createdToStarted: 24 * 60 * 60, // async action must starts within 24h after being created
                startedToCompleted: 15 * 60,
                heartbeat: 5 * 60
            },
            args: {
                ...args,
                type: 'action' as const
            }
        };
        return this.immediate(schedulingProps);
    }

    public async executeFunction(props: ExecuteFunctionProps): Promise<ExecuteFunctionReturn> {
        const notSupported = debounceNotSupported({ debounce: props.debounce, async: props.args.async, retryMax: props.retry?.max });
        if (notSupported) {
            return Err(notSupported);
        }
        const schedulingProps = this.buildFunctionSchedulingProps(props);

        if (props.args.async) {
            const res = await this.immediate(schedulingProps);
            if (res.isErr()) {
                return Err(res.error);
            }
            return Ok({ kind: 'scheduled', taskId: res.value.taskId, retryKey: res.value.retryKey });
        }

        const res = await this.immediateAndWait(schedulingProps);
        if (res.isErr()) {
            return Err(res.error);
        }
        return Ok({ kind: 'completed', ...res.value });
    }

    private buildFunctionSchedulingProps(props: ExecuteFunctionProps): ImmediateProps {
        const { args, ...rest } = props;
        return {
            ...rest,
            retry: { count: props.retry?.count || 0, max: props.retry?.max || 0 },
            timeoutSettingsInSecs: args.async
                ? {
                      createdToStarted: 24 * 60 * 60, // async function invocations must start within 24h after being created
                      startedToCompleted: 15 * 60, // async function invocations have 15 minutes to complete
                      heartbeat: 2 * 60
                  }
                : {
                      createdToStarted: 30,
                      startedToCompleted: 2 * 60, // synchronous invocations have 2 minutes to complete
                      heartbeat: 60
                  },
            args: {
                ...args,
                type: 'function' as const
            }
        };
    }

    public async executeFunctionBatch(propsList: ExecuteFunctionBatchProps[]): Promise<Result<ExecuteBatchEntryResult[], ClientError>> {
        return this.executeImmediateBatch(
            propsList.map((props) => ({
                ...this.buildFunctionSchedulingProps(props),
                rateLimitKey: String(props.args.connection.environment_id)
            }))
        );
    }

    private buildWebhookSchedulingProps(props: ExecuteWebhookProps) {
        const { args, ...rest } = props;
        return {
            ...rest,
            retry: { count: 0, max: 0 },
            timeoutSettingsInSecs: {
                createdToStarted: 5 * 60,
                startedToCompleted: 60 * 60,
                heartbeat: 5 * 60
            },
            args: {
                ...args,
                type: 'webhook' as const
            }
        };
    }

    public async executeWebhook(props: ExecuteWebhookProps): Promise<ExecuteReturn> {
        const res = await this.immediate({
            ...this.buildWebhookSchedulingProps(props),
            rateLimitKey: String(props.args.connection.environment_id)
        });
        if (res.isErr()) {
            return Err(res.error);
        }
        return Ok({ taskId: res.value.taskId, retryKey: res.value.retryKey });
    }

    /**
     * Schedule a batch of webhooks in a single orchestrator call.
     *
     * Returns per-entry results in input order.
     */
    public async executeWebhookBatch(propsList: ExecuteWebhookProps[]): Promise<Result<ExecuteBatchEntryResult[], ClientError>> {
        const entries = propsList.map((props) => {
            const schedulingProps = this.buildWebhookSchedulingProps(props);
            return {
                ...schedulingProps,
                rateLimitKey: String(props.args.connection.environment_id)
            };
        });

        return this.executeImmediateBatch(entries);
    }

    private async executeImmediateBatch(propsList: ImmediateProps[]): Promise<Result<ExecuteBatchEntryResult[], ClientError>> {
        if (propsList.length === 0) {
            return Ok([]);
        }

        const res = await this.routeFetch(postImmediateBatchRoute, {
            retryConfig: { maxAttempts: 1, maxWaitMs: Infinity, delayMs: 0, retryIf: () => false }
        })({ body: { tasks: propsList } });

        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || 'Error scheduling immediate batch',
                payload: { response: res.error.payload as any }
            });
        }

        return Ok(
            res.results.map<ExecuteBatchEntryResult>((entry) => {
                if ('error' in entry) {
                    return Err({
                        name: entry.error.code,
                        message: entry.error.message,
                        payload: 'payload' in entry.error ? entry.error.payload : {}
                    });
                }
                return Ok({ taskId: entry.taskId, retryKey: entry.retryKey });
            })
        );
    }

    public async executeOnEvent(props: ExecuteOnEventProps & { async: boolean }): Promise<VoidReturn> {
        const { args, async, ...rest } = props;
        const schedulingProps: ImmediateProps = {
            retry: { count: 0, max: 0 },
            timeoutSettingsInSecs: {
                createdToStarted: 30,
                startedToCompleted: 5 * 60,
                heartbeat: 99999
            },
            ...rest,
            args: {
                ...args,
                type: 'on-event' as const
            }
        };

        const res: Result<any, ClientError> = async ? await this.immediate(schedulingProps) : await this.immediateAndWait(schedulingProps);
        if (res.isErr()) {
            return Err(res.error);
        }
        return Ok(undefined);
    }

    public async getOutput({ retryKey, ownerKey }: { retryKey: string; ownerKey: string }): Promise<GetOutputReturn> {
        const res = await this.routeFetch(getRetryOutputRoute)({
            query: { ownerKey },
            params: { retryKey }
        });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error fetching retry '${retryKey}' output`,
                payload: { retryKey, ownerKey, response: res.error.payload as any }
            });
        }
        if (res.state === 'no_tasks') {
            return Ok({ state: 'not_found' });
        }
        if (res.state === 'in_progress') {
            return Ok({ state: 'in_progress' });
        }
        if (res.state !== 'SUCCEEDED') {
            return Err({
                name: 'all_retries_failed',
                message: `All retries failed: ${retryKey}`,
                payload: res.output
            });
        }
        return Ok({ state: 'done', output: res.output });
    }

    public async searchTasks({
        ids,
        groupKey,
        limit
    }: {
        ids?: string[];
        groupKey?: string;
        limit?: number;
    }): Promise<Result<OrchestratorTask[], ClientError>> {
        const body = {
            ...(ids ? { ids } : {}),
            ...(groupKey ? { groupKey } : {}),
            ...(limit ? { limit } : {})
        };
        const res = await this.routeFetch(postTasksSearchRoute)({ body });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error listing tasks`,
                payload: { ...body, response: res.error.payload as any }
            });
        } else {
            const tasks = res.flatMap((task) => {
                const validated = validateTask(task);
                if (validated.isErr()) {
                    logger.error(`Search: error validating task: ${validated.error.message}`);
                    return [];
                }
                return [validated.value];
            });
            return Ok(tasks);
        }
    }

    public async searchSchedules({ scheduleNames, limit }: { scheduleNames: string[]; limit: number }): Promise<SchedulesReturn> {
        const res = await this.routeFetch(postSchedulesSearchRoute)({
            body: { names: scheduleNames, limit }
        });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error listing schedules`,
                payload: { scheduleNames, response: res.error.payload as any }
            });
        } else {
            const schedules = res.flatMap((schedule) => {
                const validated = validateSchedule(schedule);
                if (validated.isErr()) {
                    logger.error(`search: error validating schedule: ${validated.error.message}`);
                    return [];
                }
                return [validated.value];
            });
            return Ok(schedules);
        }
    }

    public async dequeue({
        groupKeyPattern,
        limit,
        longPolling
    }: {
        groupKeyPattern: string;
        limit: number;
        longPolling: boolean;
    }): Promise<Result<OrchestratorTask[], ClientError>> {
        const res = await this.routeFetch(postDequeueRoute)({
            body: {
                groupKeyPattern,
                limit,
                longPolling
            }
        });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error dequeueing tasks`,
                payload: { groupKeyPattern, limit, response: res.error.payload as any }
            });
        } else {
            const dequeuedTasks = res.flatMap((task) => {
                const validated = validateTask(task);
                if (validated.isErr()) {
                    logger.error(`Dequeue: error validating task: ${validated.error.message}`);
                    return [];
                }
                return [validated.value];
            });
            return Ok(dequeuedTasks);
        }
    }

    public async heartbeat({ taskId }: { taskId: string }): Promise<Result<void, ClientError>> {
        const res = await this.routeFetch(postHeartbeatRoute)({
            params: { taskId }
        });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error heartbeating task '${taskId}'`,
                payload: { taskId, response: res.error.payload as any }
            });
        } else {
            return Ok(undefined);
        }
    }

    public async succeed({
        taskId,
        output,
        nextExecutionInMs
    }: {
        taskId: string;
        output: JsonValue;
        nextExecutionInMs?: number | undefined;
    }): Promise<Result<OrchestratorTask, ClientError>> {
        const res = await this.routeFetch(putTaskRoute)({
            params: { taskId },
            body: { output, state: 'SUCCEEDED', nextExecutionInMs }
        });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error succeeding task '${taskId}'`,
                payload: { taskId, output, response: res.error.payload as any }
            });
        } else {
            return validateTask(res).mapError((err) => ({
                name: 'succeed_failed',
                message: `Failed to mark task ${taskId} as succeeded`,
                payload: { taskId, output, err: err as any }
            }));
        }
    }

    public async failed({
        taskId,
        error,
        nextExecutionInMs
    }: {
        taskId: string;
        error: Error;
        nextExecutionInMs?: number | undefined;
    }): Promise<Result<OrchestratorTask, ClientError>> {
        const output = {
            name: error.name,
            type: 'type' in error ? (error.type as string) : 'unknown_error',
            message: error.message,
            payload: 'payload' in error ? (error.payload as any) : null,
            additional_properties: 'additional_properties' in error ? (error.additional_properties as any) : null
        };
        const res = await this.routeFetch(putTaskRoute)({
            params: { taskId },
            body: { output, state: 'FAILED', nextExecutionInMs }
        });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error failing task '${taskId}'`,
                payload: { taskId, error: output, response: res.error.payload as any }
            });
        } else {
            return validateTask(res).mapError((err) => ({
                name: 'failed_failed',
                message: `Failed to mark task ${taskId} as failed`,
                payload: { taskId, error: output, err: err as any }
            }));
        }
    }

    public async cancel({
        taskId,
        reason,
        nextExecutionInMs
    }: {
        taskId: string;
        reason: string;
        nextExecutionInMs?: number;
    }): Promise<Result<OrchestratorTask, ClientError>> {
        const res = await this.routeFetch(putTaskRoute)({
            params: { taskId },
            body: { output: reason, state: 'CANCELLED', nextExecutionInMs }
        });
        if ('error' in res) {
            return Err({
                name: res.error.code,
                message: res.error.message || `Error cancelling task '${taskId}'`,
                payload: { taskId, error: reason, response: res.error.payload as any }
            });
        } else {
            return validateTask(res).mapError((err) => ({
                name: 'cancel_failed',
                message: `Failed to mark task ${taskId} as cancelled`,
                payload: { taskId, error: reason, err: err as any }
            }));
        }
    }
}

function getErrorMessageForCode(payload: unknown, code: string): string | null {
    return getErrorForCode(payload, code)?.message ?? null;
}

function getErrorForCode(payload: unknown, code: string): { message: string; payload: JsonValue } | null {
    if (!payload || typeof payload !== 'object' || !('error' in payload)) {
        return null;
    }

    const response = payload as {
        error?: {
            code?: string;
            message?: string;
            payload?: JsonValue;
        };
    };

    if (response.error?.code !== code) {
        return null;
    }

    return { message: response.error.message || '', payload: response.error.payload ?? {} };
}

export function isDuplicateTaskNameClientError(err: unknown): boolean {
    if (!err || typeof err !== 'object') {
        return false;
    }

    const error = err as { name?: string };
    return error.name === 'duplicate_task_name';
}

// A debounced call returns the result of the task that holds the key. An asynchronous execution has no result to return yet,
// and each retry is a new task that the key does not follow.
function debounceNotSupported({
    debounce,
    async,
    retryMax = 0
}: {
    debounce: TaskDebounceOptions | undefined;
    async: boolean;
    retryMax: number | undefined;
}): ClientError | null {
    if (!debounce) {
        return null;
    }
    if (async) {
        return { name: 'not_supported', message: 'Debounce is not supported for asynchronous executions', payload: {} };
    }
    if (retryMax > 0) {
        return { name: 'not_supported', message: 'Debounce is not supported for executions with retries', payload: {} };
    }
    return null;
}

export type ExecuteBatchEntryResult = Result<{ taskId: string; retryKey: string }, ClientError>;
