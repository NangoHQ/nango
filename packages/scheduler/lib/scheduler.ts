import { isDeepStrictEqual } from 'node:util';

import { uuidv7 } from 'uuidv7';

import { Err, Ok, stringifyError } from '@nangohq/utils';

import { defaultSchedulerConfig, noopLogger } from './config.js';
import { CleaningDaemon } from './daemons/cleaning/cleaning.daemon.js';
import { ExpiringDaemon } from './daemons/expiring/expiring.daemon.js';
import { SchedulingDaemon } from './daemons/scheduling/scheduling.daemon.js';
import * as schedules from './models/schedules.js';
import * as tasks from './models/tasks.js';
import { logger, setLogger } from './utils/logger.js';

import type { SchedulerConfig, SchedulerEvent } from './config.js';
import type {
    AtProps,
    CreatedTask,
    FromScheduleProps,
    ImmediateProps,
    Schedule,
    ScheduleProps,
    ScheduleState,
    Task,
    TaskDebounceOptions,
    TaskState
} from './types.js';
import type { Result, StrictLogger } from '@nangohq/utils';
import type knex from 'knex';
import type { JsonObject, JsonValue } from 'type-fest';

export class Scheduler {
    private expiring: ExpiringDaemon;
    private scheduling: SchedulingDaemon;
    private cleaning: CleaningDaemon;
    private ac: AbortController;
    private onCallbacks: Record<TaskState, (task: Task) => void>;
    private db: knex.Knex;

    /**
     * Scheduler
     * @constructor
     * @param on - Callbacks for task state transitions
     * @returns Scheduler
     * @example
     * const scheduler = new Scheduler({
     *    on: {
     *        CREATED: (task: Task) => console.log(`Task ${task.id} created`),
     *        STARTED: (task: Task) => console.log(`Task ${task.id} started`),
     *        SUCCEEDED: (task: Task) => console.log(`Task ${task.id} succeeded`),
     *        FAILED: (task: Task) => console.log(`Task ${task.id} failed`),
     *        EXPIRED: (task: Task) => console.log(`Task ${task.id} expired`),
     *        CANCELLED: (task: Task) => console.log(`Task ${task.id} cancelled`)
     *    }
     * });
     */
    private readonly config: SchedulerConfig;
    private readonly onEvent: (event: SchedulerEvent) => void;

    constructor({
        db,
        on,
        onError,
        config = defaultSchedulerConfig,
        onEvent = () => {},
        continueOnError = false,
        logger: injectedLogger
    }: {
        db: knex.Knex;
        on: Record<TaskState, (task: Task) => void>;
        onError: (err: Error) => void;
        config?: SchedulerConfig;
        onEvent?: (event: SchedulerEvent) => void;
        /**
         * When true, a daemon that throws on a tick reports via `onError` and keeps ticking (self-healing)
         * instead of stopping. Use when `onError` only logs; leave false when `onError` is fatal (e.g. exits the process).
         */
        continueOnError?: boolean;
        logger?: StrictLogger;
    }) {
        this.ac = new AbortController();
        this.onCallbacks = on;
        this.db = db;
        this.config = config;
        if (config.limits.debounceKeyMaxTtlMs >= config.daemons.cleaningOlderThanDays * 24 * 60 * 60 * 1000) {
            throw new Error('limits.debounceKeyMaxTtlMs must be shorter than daemons.cleaningOlderThanDays');
        }
        setLogger(injectedLogger ?? noopLogger);

        const safeOnEvent = (event: SchedulerEvent): void => {
            try {
                onEvent(event);
            } catch (err) {
                logger.error(`Scheduler onEvent handler threw for ${event.type}`, err);
            }
        };
        this.onEvent = safeOnEvent;

        this.expiring = new ExpiringDaemon({
            db,
            abortSignal: this.ac.signal,
            tickIntervalMs: config.daemons.expiringTickIntervalMs,
            batchSize: config.limits.expiringBatchSize,
            onExpiring: (task: Task) => {
                const { reason } = task.output as unknown as { reason?: string };
                this.scheduleAbortTask({ aborted: task, reason: `Execution expired: ${reason || 'unknown reason'}` });
                this.onCallbacks[task.state](task);
            },
            onError,
            continueOnError
        });
        this.scheduling = new SchedulingDaemon({
            db,
            abortSignal: this.ac.signal,
            tickIntervalMs: config.daemons.schedulingTickIntervalMs,
            groupTaskCap: config.limits.groupTaskCap,
            recurringGroupMaxConcurrency: config.limits.recurringGroupMaxConcurrency,
            onScheduling: (task: Task) => {
                this.onCallbacks[task.state](task);
            },
            onEvent: safeOnEvent,
            onError,
            continueOnError
        });
        this.cleaning = new CleaningDaemon({
            db,
            abortSignal: this.ac.signal,
            tickIntervalMs: config.daemons.cleaningTickIntervalMs,
            olderThanDays: config.daemons.cleaningOlderThanDays,
            onError,
            continueOnError
        });
    }

    start(): void {
        // we don't await. Errors will be handled by the onError callback
        void this.expiring.start();
        void this.scheduling.start();
        void this.cleaning.start();
    }

    async stop(): Promise<void> {
        this.ac.abort();
        await this.cleaning.waitUntilStopped();
        await this.expiring.waitUntilStopped();
        await this.scheduling.waitUntilStopped();
    }

    /**
     * Get a task
     * @param taskId - Task ID
     * @example
     * const task = await scheduler.get({ taskId: '00000000-0000-0000-0000-000000000000' });
     */
    public async get({ taskId }: { taskId: string }): Promise<Result<Task>> {
        return tasks.get(this.db, taskId);
    }

    /**
     * Search tasks
     * @param params
     * @param params.ids - Task IDs
     * @param params.groupKey - Group key
     * @param params.state - Task state
     * @param params.scheduleId - Schedule ID
     * @param params.retryKey - Retry key
     * @param params.ownerKey - Owner key
     * @param params.limit - Limit
     * @example
     * const tasks = await scheduler.search({ groupKey: 'test', state: 'CREATED' });
     */
    public async searchTasks(params?: {
        ids?: string[];
        groupKey?: string;
        state?: TaskState;
        scheduleId?: string;
        retryKey?: string;
        ownerKey?: string;
        limit?: number;
    }): Promise<Result<Task[]>> {
        return tasks.search(this.db, params);
    }

    /**
     * Search schedules
     * @param params
     * @param params.names - Schedule names
     * @example
     * const tasks = await scheduler.searchSchedules({ names: ['scheduleA'] });
     */
    public async searchSchedules(params: {
        id?: string;
        names?: string[];
        state?: ScheduleState;
        limit: number;
        forUpdate?: boolean;
    }): Promise<Result<Schedule[]>> {
        return schedules.search(this.db, params);
    }

    public monitoring = {
        backpressure: async ({ limit }: { limit: number }): Promise<Result<{ groupKey: string; queued: number }[]>> => {
            const res = await tasks.getGroupsWithBackpressure(this.db, { limit });
            if (res.isErr()) {
                return Err(res.error);
            }
            return Ok(res.value.map(({ group_key, queued }) => ({ groupKey: group_key, queued })));
        },
        concurrencyPerGroup: async ({ queryTimeoutMs }: { queryTimeoutMs: number }): Promise<Result<Map<string, number>>> => {
            return tasks.concurrencyPerGroup(this.db, { queryTimeoutMs });
        }
    };

    /**
     * Schedule a task immediately
     * @param props - Scheduling properties or schedule name
     * @returns The task, and whether it is an existing task holding the debounce key
     * @example
     * const schedulingProps = {
     *         name: 'myName',
     *         payload: {foo: 'bar'},
     *         groupKey: 'myGroupKey',
     *         retryMax: 1,
     *         retryCount: 0,
     *         createdToStartedTimeoutSecs: 1,
     *         startedToCompletedTimeoutSecs: 1,
     *         heartbeatTimeoutSecs: 1,
     *         groupMaxConcurrency: 1
     * };
     * const scheduled = await scheduler.immediate(schedulingProps);
     */
    public async immediate(props: ImmediateProps | FromScheduleProps, opts?: { debounce?: TaskDebounceOptions | undefined }): Promise<Result<CreatedTask>> {
        if (opts?.debounce && opts.debounce.ttlMs > this.config.limits.debounceKeyMaxTtlMs) {
            return Err(new Error(`Debounce TTL must be at most ${this.config.limits.debounceKeyMaxTtlMs} ms`));
        }
        if (!('scheduleName' in props)) {
            const { result, events } = await this.db.transaction((trx) => this.insertTask(trx, { ...props, startsAfter: new Date(), scheduleId: null }, opts));
            events.forEach((event) => this.onEvent(event));
            this.onInserted(result);
            return result;
        }
        if (opts?.debounce) {
            return Err(new Error('Debounce is not supported for schedule runs'));
        }
        const events: SchedulerEvent[] = [];
        const result = await this.db.transaction<Result<CreatedTask>>(async (trx) => {
            // The schedule must be locked before inserting the task so that concurrent calls and/or scheduling daemon don't attempt to mutate the schedule while we're inserting the task.
            // noWait so that concurrent runs for the same schedule fail immediately instead of piling up
            const getSchedules = await schedules.search(trx, { names: [props.scheduleName], limit: 1, forUpdate: true, noWait: true });
            if (getSchedules.isErr()) {
                return Err(getSchedules.error);
            }
            const schedule = getSchedules.value[0];
            if (!schedule) {
                return Err(new Error(`Schedule '${props.scheduleName}' not found`));
            }
            const inserted = await this.insertTask(trx, {
                name: `${schedule.name}:${uuidv7()}`,
                payload: { ...schedule.payload, ...props.extra },
                groupKey: schedule.groupKey,
                groupMaxConcurrency: 0,
                retryMax: schedule.retryMax,
                retryCount: 0,
                createdToStartedTimeoutSecs: schedule.createdToStartedTimeoutSecs,
                startedToCompletedTimeoutSecs: schedule.startedToCompletedTimeoutSecs,
                heartbeatTimeoutSecs: schedule.heartbeatTimeoutSecs,
                startsAfter: new Date(),
                scheduleId: schedule.id,
                ownerKey: null
            });
            events.push(...inserted.events);
            return inserted.result;
        });
        events.forEach((event) => this.onEvent(event));
        this.onInserted(result);
        return result;
    }

    /**
     * Schedule a one-shot task that only becomes dequeue-able at/after `startsAfter`.
     *
     * Unlike `immediate`, the task waits until `startsAfter` before it can be dequeued. The
     * created→started timeout is measured from `startsAfter`, so long delays don't cause the task
     * to expire while waiting. Use this for deferred work (e.g. "run in 30 days").
     * @example
     * const scheduled = await scheduler.at({ ...props, startsAfter: addDays(new Date(), 30) });
     */
    public async at(props: AtProps): Promise<Result<CreatedTask>> {
        const { result, events } = await this.db.transaction((trx) => this.insertTask(trx, { ...props, scheduleId: null }));
        events.forEach((event) => this.onEvent(event));
        this.onInserted(result);
        return result;
    }

    /**
     * Create a single task within the given transaction and fire its state callback. A capped task
     * is never created, so it surfaces as an Err and a `task_dropped` event rather than a returned task.
     * When another task holds the debounce key, that task is returned and nothing is created.
     * Events are returned (not emitted) so the caller can emit them only after the transaction
     * commits, never for work that ends up rolled back.
     */
    private async insertTask(
        trx: knex.Knex,
        taskProps: tasks.TaskProps,
        opts?: { debounce?: TaskDebounceOptions | undefined }
    ): Promise<{ result: Result<CreatedTask>; events: SchedulerEvent[] }> {
        const createResult = await tasks.createOne(trx, taskProps, { groupTaskCap: this.config.limits.groupTaskCap, debounce: opts?.debounce });
        if (createResult.isErr()) {
            return { result: Err(createResult.error), events: [] };
        }
        const { task, debounced, discarded } = createResult.value;
        if (!task) {
            const events = discarded
                .filter((d) => d.reason === 'capped')
                .map((d): SchedulerEvent => ({ type: 'task_dropped', groupKey: d.props.groupKey, count: 1, reason: 'task_cap' }));
            return { result: Err(discarded[0]?.error ?? new Error(`Failed to create task '${taskProps.name}'`)), events };
        }
        if (debounced) {
            return { result: Ok({ task, debounced: true }), events: [] };
        }
        if (task.scheduleId) {
            const scheduleRes = await schedules.setLastScheduledTask(trx, [{ id: task.scheduleId, taskId: task.id, taskState: task.state }]);
            if (scheduleRes.isErr()) {
                return {
                    result: Err(`Error updating last scheduled task for schedule '${task.scheduleId}': ${stringifyError(scheduleRes.error)}`),
                    events: []
                };
            }
        }
        return { result: Ok({ task, debounced: false }), events: [] };
    }

    /**
     * Fire the state callback for a task created by `insertTask`, once its transaction has committed.
     */
    private onInserted(result: Result<CreatedTask>): void {
        if (result.isOk() && !result.value.debounced) {
            const task = result.value.task;
            this.onCallbacks[task.state](task);
        }
    }

    /**
     * Schedule a batch of tasks immediately in a single transaction.
     *
     * Returns the created tasks and the ones that couldn't be created (capped or duplicate), each
     * with the originating props. Mapping discards back to specific requests (and deciding what to
     * do with them) is left to the caller. The CREATED callback fires once per actually-created task.
     */
    public async immediateBatch(propsList: ImmediateProps[]): Promise<Result<{ created: Task[]; discarded: tasks.DiscardedTask[] }>> {
        return this.atBatch(propsList);
    }

    /**
     * Schedule a batch of tasks in a single transaction. Each task becomes dequeue-able at/after its
     * own `startsAfter`, defaulting to the insert time (computed inside the transaction, so a slow or
     * large batch doesn't eat into the created→started timeout) when omitted.
     *
     * Returns the created tasks and the ones that couldn't be created (capped or duplicate), each
     * with the originating props. Mapping discards back to specific requests (and deciding what to
     * do with them) is left to the caller. The CREATED callback fires once per actually-created task.
     */
    public async atBatch(propsList: (ImmediateProps & { startsAfter?: Date })[]): Promise<Result<{ created: Task[]; discarded: tasks.DiscardedTask[] }>> {
        if (propsList.length === 0) {
            return Ok({ created: [], discarded: [] });
        }
        const cappedCounts = new Map<string, number>();
        const result = await this.db.transaction<Result<{ created: Task[]; discarded: tasks.DiscardedTask[] }>>(async (trx) => {
            const now = new Date();
            const taskPropsList: tasks.TaskProps[] = propsList.map((props) => ({
                ...props,
                startsAfter: props.startsAfter ?? now,
                scheduleId: null
            }));

            const createResult = await tasks.create(trx, taskPropsList, {
                groupTaskCap: this.config.limits.groupTaskCap,
                onConflict: 'skip'
            });
            if (createResult.isErr()) {
                return Err(createResult.error);
            }

            for (const d of createResult.value.discarded) {
                if (d.reason === 'capped') {
                    cappedCounts.set(d.props.groupKey, (cappedCounts.get(d.props.groupKey) ?? 0) + 1);
                }
            }

            for (const task of createResult.value.created) {
                this.onCallbacks[task.state](task);
            }

            return Ok(createResult.value);
        });
        for (const [groupKey, count] of cappedCounts) {
            this.onEvent({ type: 'task_dropped', groupKey, count, reason: 'task_cap' });
        }
        return result;
    }

    /**
     * Create missing recurring schedules and restore deleted schedules.
     * Existing live schedules only receive frequency and payload changes.
     * Use explicit state transitions to pause or resume an existing schedule.
     * @param props - Properties for one schedule or a batch of schedules
     * @returns The resulting schedule or schedules
     * @example
     * const schedulingProps = {
     *    name: 'schedule-name',
     *    startsAt: new Date(),
     *    frequencyMs: 300_00,
     *    payload: {foo: 'bar'}
     *    groupKey: 'myGroupKey',
     *    retryMax: 1,
     *    retryCount: 0,
     *    createdToStartedTimeoutSecs: 1,
     *    startedToCompletedTimeoutSecs: 1,
     *    heartbeatTimeoutSecs: 1,
     * };
     * const schedule = await scheduler.recurring(schedulingProps);
     */
    public async recurring(props: ScheduleProps): Promise<Result<Schedule>>;
    public async recurring(props: ScheduleProps[]): Promise<Result<Schedule[]>>;
    public async recurring(props: ScheduleProps | ScheduleProps[]): Promise<Result<Schedule | Schedule[]>> {
        const entries = Array.isArray(props) ? props : [props];

        try {
            const result = await this.db.transaction(async (trx) => {
                const created = await schedules.createBatch(trx, entries);
                if (created.isErr()) {
                    throw created.error;
                }

                const updates: { id: string; frequencyMs?: number; payload?: ScheduleProps['payload'] }[] = [];
                const byName = new Map(created.value.map((schedule) => [schedule.name, schedule]));
                for (const requested of entries) {
                    const schedule = byName.get(requested.name);
                    if (!schedule) {
                        throw new Error(`Schedule '${requested.name}' missing after creation`);
                    }

                    const frequencyChanged = schedule.frequencyMs !== requested.frequencyMs;
                    const payloadChanged = !isDeepStrictEqual(schedule.payload, requested.payload);

                    if (frequencyChanged || payloadChanged) {
                        updates.push({
                            id: schedule.id,
                            ...(frequencyChanged && { frequencyMs: requested.frequencyMs }),
                            ...(payloadChanged && { payload: requested.payload })
                        });
                    }
                }

                const updated = await schedules.update(trx, updates);
                if (updated.isErr()) {
                    throw updated.error;
                }
                for (const schedule of updated.value) {
                    byName.set(schedule.name, schedule);
                }
                return Array.from(byName.values());
            });

            return Ok(Array.isArray(props) ? result : result[0]!);
        } catch (err) {
            return Err(err instanceof Error ? err : new Error(stringifyError(err)));
        }
    }

    /**
     * Dequeue tasks
     * @param groupKey - Group key or group key pattern (e.g. 'myGroupKey*')
     * @param limit - Limit
     * @returns Task[]
     * @example
     * const dequeued = await scheduler.dequeue({ groupKey: 'test', limit: 1 });
     */
    public async dequeue({ groupKeyPattern, limit }: { groupKeyPattern: string; limit: number }): Promise<Result<Task[]>> {
        const dequeued = await tasks.dequeue(this.db, { groupKeyPattern, limit });
        if (dequeued.isOk()) {
            dequeued.value.forEach((task) => this.onCallbacks[task.state](task));
        }
        return dequeued;
    }

    /**
     * Task Heartbeat
     * @param taskId - Task ID
     * @returns Task
     * @example
     * const heartbeat = await scheduler.heartbeat({ taskId: 'test' });
     */
    public async heartbeat({ taskId }: { taskId: string }): Promise<Result<Task>> {
        return tasks.heartbeat(this.db, taskId);
    }

    /**
     * Mark task as Succeeded
     * @param taskId - Task ID
     * @param output - Output
     * @returns Task
     * @example
     * const succeed = await scheduler.succeed({ taskId: '00000000-0000-0000-0000-000000000000', output: {foo: 'bar'} });
     */
    public async succeed({
        taskId,
        output,
        nextExecutionInMs
    }: {
        taskId: string;
        output: JsonValue;
        nextExecutionInMs?: number | undefined;
    }): Promise<Result<Task>> {
        const newState: TaskState = 'SUCCEEDED';
        const succeeded: Result<Task> = await this.db.transaction(async (trx) => {
            const res = await tasks.transitionState(trx, { taskId, newState, output });
            if (res.isOk() && this.isSchedulable(res.value)) {
                const scheduleRes = await schedules.scheduleNextExecution(trx, {
                    taskIds: [taskId],
                    taskState: newState,
                    nextExecutionInMs
                });
                if (scheduleRes.isErr()) {
                    return Err(`Error updating last scheduled task state for task '${taskId}': ${stringifyError(scheduleRes.error)}`);
                }
            }
            return res;
        });
        if (succeeded.isOk()) {
            const task = succeeded.value;
            this.onCallbacks[task.state](task);
        }
        return succeeded;
    }

    /**
     * Fail a task
     * @param taskId - Task ID
     * @param error - Json object representing the error
     * @returns Task
     * @example
     * const failed = await scheduler.fail({ taskId: '00000000-0000-0000-0000-000000000000', error: {message: 'error'});
     */
    public async fail({
        taskId,
        error,
        nextExecutionInMs
    }: {
        taskId: string;
        error: JsonValue;
        nextExecutionInMs?: number | undefined;
    }): Promise<Result<Task>> {
        const newState: TaskState = 'FAILED';
        const events: SchedulerEvent[] = [];
        let retry: Result<CreatedTask> | undefined;
        const result: Result<Task> = await this.db.transaction(async (trx) => {
            const task = await tasks.get(trx, taskId);
            if (task.isErr()) {
                return Err(`fail: Error fetching task '${taskId}': ${stringifyError(task.error)}`);
            }
            // if task is from a schedule,
            // lock the schedule to prevent concurrent update or scheduling of tasks
            // while we are potentially creating a new retry task
            if (task.value.scheduleId) {
                await schedules.search(trx, { id: task.value.scheduleId, limit: 1, forUpdate: true });
            }

            const failed = await tasks.transitionState(trx, { taskId, newState, output: error });
            if (failed.isOk()) {
                if (this.isSchedulable(failed.value)) {
                    const scheduleRes = await schedules.scheduleNextExecution(trx, {
                        taskIds: [taskId],
                        taskState: newState,
                        nextExecutionInMs
                    });
                    if (scheduleRes.isErr()) {
                        return Err(`Error updating last scheduled task state for task '${taskId}': ${stringifyError(scheduleRes.error)}`);
                    }
                }
                const task = failed.value;
                // Create a new task if the task is retryable
                if (task.retryMax > task.retryCount) {
                    const taskProps: ImmediateProps = {
                        name: `${task.name}:${task.retryCount + 1}`, // Append retry count to make it unique
                        payload: task.payload,
                        groupKey: task.groupKey,
                        groupMaxConcurrency: task.groupMaxConcurrency,
                        retryMax: task.retryMax,
                        retryCount: task.retryCount + 1,
                        createdToStartedTimeoutSecs: task.createdToStartedTimeoutSecs,
                        startedToCompletedTimeoutSecs: task.startedToCompletedTimeoutSecs,
                        heartbeatTimeoutSecs: task.heartbeatTimeoutSecs,
                        ownerKey: task.ownerKey,
                        retryKey: task.retryKey
                    };
                    // created in the same transaction so the retry only exists if FAILED commits,
                    // inside a savepoint so a failed insert doesn't abort the FAILED transition
                    try {
                        retry = await trx.transaction(async (savepoint) => {
                            const inserted = await this.insertTask(savepoint, { ...taskProps, startsAfter: new Date(), scheduleId: null });
                            events.push(...inserted.events);
                            if (inserted.result.isErr()) {
                                throw inserted.result.error;
                            }
                            return inserted.result;
                        });
                    } catch (err) {
                        logger.error(`Error retrying task '${taskId}': ${stringifyError(err)}`);
                    }
                }
            }
            return failed;
        });
        events.forEach((event) => this.onEvent(event));
        if (result.isOk()) {
            if (retry) {
                this.onInserted(retry);
            }
            const task = result.value;
            this.onCallbacks[task.state](task);
        }
        return result;
    }

    /**
     * Cancel a task
     * @param cancelBy - Cancel by task id
     * @param reason - Reason for cancellation
     * @returns Task
     * @example
     * const cancelled = await scheduler.cancel({ taskId: '00000000-0000-0000-0000-000000000000' });
     */
    public async cancel({
        taskId,
        reason,
        nextExecutionInMs
    }: {
        taskId: string;
        reason: JsonValue;
        nextExecutionInMs?: number | undefined;
    }): Promise<Result<Task>> {
        const newState: TaskState = 'CANCELLED';
        const cancelled: Result<Task> = await this.db.transaction(async (trx) => {
            const res = await tasks.transitionState(trx, {
                taskId: taskId,
                newState,
                output: { reason }
            });
            if (res.isOk() && this.isSchedulable(res.value)) {
                const scheduleRes = await schedules.scheduleNextExecution(trx, {
                    taskIds: [taskId],
                    taskState: newState,
                    nextExecutionInMs
                });
                if (scheduleRes.isErr()) {
                    return Err(`Error updating last scheduled task state for task '${taskId}': ${stringifyError(scheduleRes.error)}`);
                }
            }
            return res;
        });
        if (cancelled.isOk()) {
            const task = cancelled.value;
            await this.scheduleAbortTask({ aborted: task, reason: `Execution was cancelled` });
            this.onCallbacks[task.state](task);
        }
        return cancelled;
    }

    /**
     * Set schedule state
     * @param scheduleName - Schedule name
     * @param state - Schedule state
     * @param preserveIfPaused - If the schedule is currently `PAUSED`, leave it alone regardless of the
     * requested `state`. Lets a caller request "do this, but don't clobber an existing pause" in one round
     * trip instead of checking state first and conditionally calling this after.
     * @notes Cancels all running tasks if the schedule is paused or deleted
     * @returns Schedule
     * @example
     * const schedule = await scheduler.setScheduleState({ scheduleName: 'schedule123', state: 'PAUSED' });
     */
    public async setScheduleState({
        scheduleName,
        state,
        preserveIfPaused = false
    }: {
        scheduleName: string;
        state: ScheduleState;
        preserveIfPaused?: boolean;
    }): Promise<Result<Schedule>> {
        let cancelledTasks: Task[] = [];
        try {
            const schedule = await this.db.transaction(async (trx) => {
                const transitioned = await this.transitionScheduleStateInTrx(trx, { scheduleName, state, preserveIfPaused });
                if (transitioned.isErr()) {
                    throw transitioned.error;
                }
                if (!transitioned.value.schedule) {
                    throw new Error(`Schedule '${scheduleName}' not found`);
                }
                cancelledTasks = transitioned.value.cancelledTasks;
                return transitioned.value.schedule;
            });
            // Fire callbacks only after the transaction has committed.
            cancelledTasks.forEach((task) => this.onCallbacks[task.state](task));
            return Ok(schedule);
        } catch (err) {
            return Err(err instanceof Error ? err : new Error(stringifyError(err)));
        }
    }

    /**
     * Set the state of many schedules atomically
     */
    public async setScheduleStates({ scheduleNames, state }: { scheduleNames: string[]; state: ScheduleState }): Promise<Result<void>> {
        let cancelledTasks: Task[] = [];
        try {
            await this.db.transaction(async (trx) => {
                const collected: Task[] = [];
                for (const scheduleName of scheduleNames) {
                    const transitioned = await this.transitionScheduleStateInTrx(trx, { scheduleName, state });
                    if (transitioned.isErr()) {
                        throw transitioned.error; // roll back the whole batch
                    }
                    collected.push(...transitioned.value.cancelledTasks);
                }
                cancelledTasks = collected;
            });
            cancelledTasks.forEach((task) => this.onCallbacks[task.state](task));
            return Ok(undefined);
        } catch (err) {
            return Err(new Error(`Failed to set state for batch of ${scheduleNames.length} schedule(s): ${stringifyError(err)}`));
        }
    }

    /**
     * Transition one schedule's state within an existing transaction (locking it, cancelling its running tasks
     * when paused/deleted). Returns `schedule: null` for a missing schedule so callers decide whether that's an
     * error (single) or a tolerated no-op (batch). Cancelled tasks are returned so callbacks fire post-commit.
     */
    private async transitionScheduleStateInTrx(
        trx: knex.Knex.Transaction,
        { scheduleName, state, preserveIfPaused = false }: { scheduleName: string; state: ScheduleState; preserveIfPaused?: boolean }
    ): Promise<Result<{ schedule: Schedule | null; cancelledTasks: Task[] }>> {
        // forUpdate = true so that the schedule is locked to prevent any concurrent update or concurrent scheduling of tasks
        const found = await schedules.search(trx, { names: [scheduleName], limit: 1, forUpdate: true });
        if (found.isErr()) {
            return Err(found.error);
        }
        const schedule = found.value[0];
        if (!schedule) {
            return Ok({ schedule: null, cancelledTasks: [] });
        }
        if (schedule.state === state) {
            // No-op if the schedule is already in the desired state
            return Ok({ schedule, cancelledTasks: [] });
        }
        if (preserveIfPaused && schedule.state === 'PAUSED') {
            // The caller opted not to override an existing pause, regardless of the requested transition — leave it alone.
            return Ok({ schedule, cancelledTasks: [] });
        }

        const cancelledTasks: Task[] = [];
        if (state === 'DELETED' || state === 'PAUSED') {
            const runningTasks = await tasks.search(trx, {
                scheduleId: schedule.id,
                states: ['CREATED', 'STARTED']
            });
            if (runningTasks.isErr()) {
                return Err(`Error fetching tasks for schedule '${scheduleName}': ${stringifyError(runningTasks.error)}`);
            }
            for (const task of runningTasks.value) {
                const newState = 'CANCELLED';
                const t = await tasks.transitionState(trx, { taskId: task.id, newState, output: { reason: `schedule ${state}` } });
                if (t.isErr()) {
                    return Err(`Error cancelling task '${task.id}': ${stringifyError(t.error)}`);
                }
                const scheduleRes = await schedules.scheduleNextExecution(trx, { taskIds: [task.id], taskState: newState });
                if (scheduleRes.isErr()) {
                    return Err(`Error updating last scheduled task state for task '${task.id}': ${stringifyError(scheduleRes.error)}`);
                }
                cancelledTasks.push(t.value);
            }
        }

        const res = await schedules.transitionState(trx, schedule.id, state);
        if (res.isErr()) {
            return Err(`Error transitioning schedule '${scheduleName}': ${stringifyError(res.error)}`);
        }
        return Ok({ schedule: res.value, cancelledTasks });
    }

    /**
     * Set schedule frequency
     * @param scheduleName - Schedule name
     * @param frequencyMs - Frequency in milliseconds
     * @returns Schedule
     * @example
     * const schedule = await scheduler.setScheduleFrequency({ scheduleName: 'schedule123', frequencyMs: 600_000 });
     */
    public async setScheduleFrequency({ scheduleName, frequencyMs }: { scheduleName: string; frequencyMs: number }): Promise<Result<Schedule>> {
        return this.db.transaction(async (trx) => {
            const schedule = await schedules.search(trx, { names: [scheduleName], limit: 1 });
            if (schedule.isErr()) {
                return Err(schedule.error);
            }
            if (!schedule.value[0]) {
                return Err(`Schedule '${scheduleName}' not found`);
            }
            // No-op if the schedule is already in the desired frequency
            if (schedule.value[0].frequencyMs === frequencyMs) {
                return Ok(schedule.value[0]);
            }
            const res = await schedules.update(trx, [{ id: schedule.value[0].id, frequencyMs }]);
            if (res.isErr()) {
                return Err(`Error updating schedule frequency '${scheduleName}': ${stringifyError(res.error)}`);
            }
            return Ok(res.value[0]!);
        });
    }

    /**
     * Abort a task
     * @param aborted - Task to abort
     * @param reason - Reason for aborting
     * @returns Task
     * @example
     * const abortTask = await scheduler.abortTask({ aborted: task, reason: 'User requested' });
     */
    public async scheduleAbortTask({ aborted, reason }: { aborted: Task; reason: string }): Promise<Result<Task>> {
        const abortType = 'abort';

        // no need to abort an abort task
        const isAbortPayload = (payload: JsonObject) => {
            return 'type' in payload && payload['type'] === abortType;
        };
        if (isAbortPayload(aborted.payload)) {
            return Err(`Task is already an abort task`);
        }

        const payload: JsonObject = {
            ...aborted.payload,
            type: abortType,
            abortedTask: {
                id: aborted.id,
                state: aborted.state
            },
            reason
        };
        const abortTask = await this.immediate({
            name: `abort:${aborted.name}`,
            payload: payload,
            groupKey: aborted.groupKey,
            groupMaxConcurrency: aborted.groupMaxConcurrency,
            retryMax: 0,
            retryCount: 0,
            createdToStartedTimeoutSecs: 60,
            startedToCompletedTimeoutSecs: 60,
            heartbeatTimeoutSecs: 60,
            ownerKey: aborted.ownerKey
        });
        if (abortTask.isErr()) {
            logger.error(`Failed to create abort task`, abortTask.error);
            return Err(abortTask.error);
        }
        return Ok(abortTask.value.task);
    }

    /**
     * A task is schedulable if it links back to a `schedule` (i.e., it has a schedule id).
     * Attempting to reschedule an unschedulable task (i.e., actions, webhooks, on-events) is a no-op that would only waste database resources.
     */
    private isSchedulable(task: Task): boolean {
        return task.scheduleId !== null;
    }
}
