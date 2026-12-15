import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { nanoid } from '@nangohq/utils';

import { defaultSchedulerConfig } from './config.js';
import { getTestDbClient } from './db/helpers.test.js';
import { isDuplicateTaskNameError, isScheduleLockedError, isScheduleTaskAlreadyRunningError, isTaskCapExceededError } from './errors.js';
import { DEBOUNCE_KEYS_TABLE } from './models/debounceKeys.js';
import * as groupOverrides from './models/groupOverrides.js';
import * as schedules from './models/schedules.js';
import { TASKS_TABLE } from './models/tasks.js';
import { Scheduler } from './scheduler.js';

import type { DBDebounceKey } from './models/debounceKeys.js';
import type { TaskProps } from './models/tasks.js';
import type { Schedule, ScheduleState, Task } from './types.js';

describe('Scheduler', () => {
    const dbClient = getTestDbClient('scheduler');
    const callbacks = {
        CREATED: vi.fn((task: Task) => expect(task.state).toBe('CREATED')),
        STARTED: vi.fn((task: Task) => expect(task.state).toBe('STARTED')),
        SUCCEEDED: vi.fn((task: Task) => expect(task.state).toBe('SUCCEEDED')),
        FAILED: vi.fn((task: Task) => expect(task.state).toBe('FAILED')),
        EXPIRED: vi.fn((task: Task) => expect(task.state).toBe('EXPIRED')),
        CANCELLED: vi.fn((task: Task) => expect(task.state).toBe('CANCELLED'))
    };
    const scheduler = new Scheduler({ db: dbClient.db, on: callbacks, onError: () => {} });

    beforeAll(async () => {
        scheduler.start();
        await dbClient.migrate();
    });

    afterEach(() => {
        callbacks.CREATED.mockReset();
        callbacks.STARTED.mockReset();
        callbacks.SUCCEEDED.mockReset();
        callbacks.FAILED.mockReset();
        callbacks.EXPIRED.mockReset();
        callbacks.CANCELLED.mockReset();
    });

    afterAll(async () => {
        await scheduler.stop();
        await dbClient.clearDatabase();
        await dbClient.destroy();
    });

    it('mark task as SUCCEEDED', async () => {
        const task = await immediate(scheduler);
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        const succeeded = (await scheduler.succeed({ taskId: task.id, output: { foo: 'bar' } })).unwrap();
        expect(succeeded.state).toBe('SUCCEEDED');
    });
    it('should retry failed task if max retries is not reached', async () => {
        const task = await immediate(scheduler, { taskProps: { retryMax: 2, retryCount: 1 } });
        await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 });
        (await scheduler.fail({ taskId: task.id, error: { message: 'failure happened' } })).unwrap();
        const retried = (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        expect(retried.length).toBe(1);
        expect(retried[0]?.retryKey).toBe(task.retryKey);
    });
    it('should not retry failed task if reached max retries', async () => {
        const task = await immediate(scheduler, { taskProps: { retryMax: 2, retryCount: 2 } });
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        (await scheduler.fail({ taskId: task.id, error: { message: 'failure happened' } })).unwrap();
        const retried = (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        expect(retried.length).toBe(0);
    });
    it('should dequeue task', async () => {
        const task = await immediate(scheduler);
        const dequeued = (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        expect(dequeued.length).toBe(1);
    });
    it('should call callback when task is created', async () => {
        await immediate(scheduler);
        expect(callbacks.CREATED).toHaveBeenCalledOnce();
    });
    it('should return a duplicate-name error when an immediate task already exists', async () => {
        const name = `dup-${nanoid()}`;
        const groupKey = nanoid();

        await immediate(scheduler, { taskProps: { name, groupKey } });

        const duplicate = await scheduler.immediate({
            name,
            payload: {},
            groupKey,
            groupMaxConcurrency: 0,
            retryMax: 1,
            retryCount: 0,
            createdToStartedTimeoutSecs: 3600,
            startedToCompletedTimeoutSecs: 3600,
            heartbeatTimeoutSecs: 600,
            ownerKey: null,
            retryKey: null
        });

        expect(duplicate.isErr()).toBe(true);
        if (duplicate.isErr()) {
            expect(isDuplicateTaskNameError(duplicate.error)).toBe(true);
        }
        expect(callbacks.CREATED).toHaveBeenCalledOnce();
    });
    it('should call callback when task is started', async () => {
        const task = await immediate(scheduler);
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        expect(callbacks.STARTED).toHaveBeenCalledOnce();
    });
    it('should call callback when task is failed', async () => {
        const task = await immediate(scheduler);
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        (await scheduler.fail({ taskId: task.id, error: { message: 'failure happened' } })).unwrap();
        expect(callbacks.FAILED).toHaveBeenCalledOnce();
    });
    it('should call failed callback only once the FAILED state is visible to other connections', async () => {
        let stateRead: Promise<string | undefined> | undefined;
        const localScheduler = new Scheduler({
            db: dbClient.db,
            on: {
                CREATED: () => {},
                STARTED: () => {},
                SUCCEEDED: () => {},
                FAILED: (task: Task) => {
                    stateRead = dbClient.db
                        .from(TASKS_TABLE)
                        .where('id', task.id)
                        .first('state')
                        .then((row: { state: string } | undefined) => row?.state);
                },
                EXPIRED: () => {},
                CANCELLED: () => {}
            },
            onError: () => {}
        });
        try {
            const task = await immediate(localScheduler, { taskProps: { retryMax: 1, retryCount: 0 } });
            (await localScheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
            (await localScheduler.fail({ taskId: task.id, error: { message: 'failure happened' } })).unwrap();
            expect(await stateRead).toBe('FAILED');
        } finally {
            await localScheduler.stop();
        }
    });
    it('should not create a retry if the FAILED transition does not commit', async () => {
        let crashNextTransaction = false;
        // the next transaction rolls back after its work is done, as if the process died before commit
        const crashingDb = new Proxy(dbClient.db, {
            get(target, prop, receiver) {
                if (prop === 'transaction' && crashNextTransaction) {
                    crashNextTransaction = false;
                    return (cb: (trx: typeof target) => Promise<unknown>) =>
                        target.transaction(async (trx) => {
                            await cb(trx);
                            throw new Error('crash before commit');
                        });
                }
                return Reflect.get(target, prop, receiver);
            }
        });
        const localScheduler = new Scheduler({ db: crashingDb, on: callbacks, onError: () => {} });
        try {
            const task = await immediate(localScheduler, { taskProps: { retryMax: 1, retryCount: 0 } });
            (await localScheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
            crashNextTransaction = true;
            await expect(localScheduler.fail({ taskId: task.id, error: { message: 'failure happened' } })).rejects.toThrow('crash before commit');

            const [taskAfter] = (await localScheduler.searchTasks({ ids: [task.id] })).unwrap();
            expect(taskAfter?.state).toBe('STARTED');
            const retries = await dbClient.db.from(TASKS_TABLE).where('name', `${task.name}:1`);
            expect(retries.length).toBe(0);
        } finally {
            await localScheduler.stop();
        }
    });
    it('should call callback when task is succeeded', async () => {
        const task = await immediate(scheduler);
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        (await scheduler.succeed({ taskId: task.id, output: { foo: 'bar' } })).unwrap();
        expect(callbacks.SUCCEEDED).toHaveBeenCalledOnce();
    });
    it('should call callback when task is cancelled', async () => {
        const task = await immediate(scheduler);
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        (await scheduler.cancel({ taskId: task.id, reason: 'cancelled by user' })).unwrap();
        expect(callbacks.CANCELLED).toHaveBeenCalledOnce();
    });
    it('should call callback when task is expired', async () => {
        const timeoutMs = 1000;
        await immediate(scheduler, { taskProps: { createdToStartedTimeoutSecs: timeoutMs / 1000 } });
        await new Promise((resolve) => setTimeout(resolve, timeoutMs + defaultSchedulerConfig.daemons.expiringTickIntervalMs));
        expect(callbacks.EXPIRED).toHaveBeenCalledOnce();
    });
    it('should monitor and expires created tasks if timeout is reached', async () => {
        const timeoutMs = 1000;
        const task = await immediate(scheduler, { taskProps: { createdToStartedTimeoutSecs: timeoutMs / 1000 } });
        await new Promise((resolve) => setTimeout(resolve, timeoutMs + defaultSchedulerConfig.daemons.expiringTickIntervalMs));
        const [expired] = (await scheduler.searchTasks({ ids: [task.id] })).unwrap();
        expect(expired?.state).toBe('EXPIRED');
    });
    it('should monitor and expires started tasks if timeout is reached', async () => {
        const timeoutMs = 1000;
        const task = await immediate(scheduler, { taskProps: { startedToCompletedTimeoutSecs: timeoutMs / 1000 } });
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        await new Promise((resolve) => setTimeout(resolve, timeoutMs + defaultSchedulerConfig.daemons.expiringTickIntervalMs));
        const [taskAfter] = (await scheduler.searchTasks({ ids: [task.id] })).unwrap();
        expect(taskAfter?.state).toBe('EXPIRED');
    });
    it('should monitor and expires started tasks if heartbeat timeout is reached', async () => {
        const timeoutMs = 1000;
        const task = await immediate(scheduler, { taskProps: { heartbeatTimeoutSecs: timeoutMs / 1000 } });
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        await new Promise((resolve) => setTimeout(resolve, timeoutMs + defaultSchedulerConfig.daemons.expiringTickIntervalMs));
        const [taskAfter] = (await scheduler.searchTasks({ ids: [task.id] })).unwrap();
        expect(taskAfter?.state).toBe('EXPIRED');
    });
    it('should set schedule last scheduled task state', async () => {
        const schedule = await recurring({ scheduler });
        const task = await immediate(scheduler, { schedule });
        const [scheduleAfter] = (await scheduler.searchSchedules({ id: schedule.id, limit: 1 })).unwrap();
        expect(scheduleAfter?.lastScheduledTaskId).toBe(task.id);
    });
    it('should update last scheduled task when task is succeeded', async () => {
        const schedule = await recurring({ scheduler });
        const task = await immediate(scheduler, { schedule });
        const dequeued = (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        expect(dequeued.length).toBe(1);
        (await scheduler.succeed({ taskId: task.id, output: { foo: 'bar' } })).unwrap();
        const [scheduleAfter] = (await scheduler.searchSchedules({ id: schedule.id, limit: 1 })).unwrap();
        expect(scheduleAfter?.lastScheduledTaskId).toBe(task.id);
        expect(scheduleAfter?.lastScheduledTaskState).toBe('SUCCEEDED');
        expect(scheduleAfter?.nextExecutionAt).toEqual(new Date((scheduleAfter?.startsAt.getTime() || 0) + (scheduleAfter?.frequencyMs || 0)));
    });
    it('should update last scheduled task when task is failed', async () => {
        const schedule = await recurring({ scheduler });
        const task = await immediate(scheduler, { schedule });
        const dequeued = (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        expect(dequeued.length).toBe(1);
        (await scheduler.fail({ taskId: task.id, error: { message: 'failure happened' } })).unwrap();
        const [scheduleAfter] = (await scheduler.searchSchedules({ id: schedule.id, limit: 1 })).unwrap();
        expect(scheduleAfter?.lastScheduledTaskId).toBe(task.id);
        expect(scheduleAfter?.lastScheduledTaskState).toBe('FAILED');
        expect(scheduleAfter?.nextExecutionAt).toEqual(new Date((scheduleAfter?.startsAt.getTime() || 0) + (scheduleAfter?.frequencyMs || 0)));
    });
    it('should update last scheduled task when task is cancelled', async () => {
        const schedule = await recurring({ scheduler });
        const task = await immediate(scheduler, { schedule });
        const dequeued = (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        expect(dequeued.length).toBe(1);
        (await scheduler.cancel({ taskId: task.id, reason: 'cancelled by user' })).unwrap();
        const [scheduleAfter] = (await scheduler.searchSchedules({ id: schedule.id, limit: 1 })).unwrap();
        expect(scheduleAfter?.lastScheduledTaskId).toBe(task.id);
        expect(scheduleAfter?.lastScheduledTaskState).toBe('CANCELLED');
        expect(scheduleAfter?.nextExecutionAt).toEqual(new Date((scheduleAfter?.startsAt.getTime() || 0) + (scheduleAfter?.frequencyMs || 0)));
    });
    it('should override next execution when succeed is called with nextExecutionInMs', async () => {
        const schedule = await recurring({ scheduler });
        const task = await immediate(scheduler, { schedule });
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        const nextExecutionInMs = 9_999_999;
        (await scheduler.succeed({ taskId: task.id, output: {}, nextExecutionInMs })).unwrap();
        const [scheduleAfter] = (await scheduler.searchSchedules({ id: schedule.id, limit: 1 })).unwrap();
        expect(scheduleAfter?.nextExecutionAt).toBeWithinMs(new Date(Date.now() + nextExecutionInMs), 3_000);
    });
    it('should override next execution when fail is called with nextExecutionInMs', async () => {
        const schedule = await recurring({ scheduler });
        const task = await immediate(scheduler, { schedule });
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        const nextExecutionInMs = 9_999_999;
        (await scheduler.fail({ taskId: task.id, error: { message: 'failure' }, nextExecutionInMs })).unwrap();
        const [scheduleAfter] = (await scheduler.searchSchedules({ id: schedule.id, limit: 1 })).unwrap();
        expect(scheduleAfter?.nextExecutionAt).toBeWithinMs(new Date(Date.now() + nextExecutionInMs), 3_000);
    });
    it('should override next execution when cancel is called with nextExecutionInMs', async () => {
        const schedule = await recurring({ scheduler });
        const task = await immediate(scheduler, { schedule });
        (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        const nextExecutionInMs = 9_999_999;
        (await scheduler.cancel({ taskId: task.id, reason: 'cancelled', nextExecutionInMs })).unwrap();
        const [scheduleAfter] = (await scheduler.searchSchedules({ id: schedule.id, limit: 1 })).unwrap();
        expect(scheduleAfter?.nextExecutionAt).toBeWithinMs(new Date(Date.now() + nextExecutionInMs), 3_000);
    });
    it('should not run an immediate task for a schedule if another task is already running', async () => {
        const schedule = await recurring({ scheduler });
        await immediate(scheduler, { schedule }); // first task: OK
        await expect(immediate(scheduler, { schedule })).rejects.toSatisfy(isScheduleTaskAlreadyRunningError);
    });
    it('should create exactly one task for concurrent immediate calls on the same schedule', async () => {
        const schedule = await recurring({ scheduler });

        const results = await Promise.allSettled([immediate(scheduler, { schedule }), immediate(scheduler, { schedule })]);
        const created = results.filter((result): result is PromiseFulfilledResult<Task> => result.status === 'fulfilled');
        const rejected = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');

        expect(created).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        // the loser either fails to acquire the schedule lock or, if it acquired it after the winner committed, conflicts on the task
        expect(isScheduleLockedError(rejected[0]?.reason) || isScheduleTaskAlreadyRunningError(rejected[0]?.reason)).toBe(true);
        expect((await scheduler.searchTasks({ scheduleId: schedule.id, state: 'CREATED' })).unwrap()).toHaveLength(1);
        expect(callbacks.CREATED).toHaveBeenCalledOnce();
    });
    it('should not run an immediate task for a schedule locked by another transaction', async () => {
        const schedule = await recurring({ scheduler });

        await dbClient.db.transaction(async (trx) => {
            (await schedules.search(trx, { id: schedule.id, limit: 1, forUpdate: true })).unwrap();
            await expect(immediate(scheduler, { schedule })).rejects.toSatisfy(isScheduleLockedError);
        });

        expect((await scheduler.searchTasks({ scheduleId: schedule.id })).unwrap()).toHaveLength(0);
    });
    it('should create an uncapped task when immediate is called for a schedule', async () => {
        const schedule = await recurring({ scheduler });
        const task = await immediate(scheduler, { schedule });
        expect(task.groupMaxConcurrency).toBe(0);
    });
    it('should change schedule state', async () => {
        const paused = await recurring({ scheduler, state: 'PAUSED' });
        expect(paused.state).toBe('PAUSED');
        const unpaused = (await scheduler.setScheduleState({ scheduleName: paused.name, state: 'STARTED' })).unwrap();
        expect(unpaused.state).toBe('STARTED');
        const deleted = (await scheduler.setScheduleState({ scheduleName: unpaused.name, state: 'DELETED' })).unwrap();
        expect(deleted.state).toBe('DELETED');
        expect(deleted.deletedAt).not.toBe(null);
    });
    it('should leave a paused schedule paused when resuming with preserveIfPaused', async () => {
        const paused = await recurring({ scheduler, state: 'PAUSED' });
        const result = (await scheduler.setScheduleState({ scheduleName: paused.name, state: 'STARTED', preserveIfPaused: true })).unwrap();
        expect(result.state).toBe('PAUSED');
    });
    it('should resume a paused schedule when preserveIfPaused is not set', async () => {
        const paused = await recurring({ scheduler, state: 'PAUSED' });
        const result = (await scheduler.setScheduleState({ scheduleName: paused.name, state: 'STARTED' })).unwrap();
        expect(result.state).toBe('STARTED');
    });
    it('should resume a paused schedule when preserveIfPaused is explicitly false', async () => {
        const paused = await recurring({ scheduler, state: 'PAUSED' });
        const result = (await scheduler.setScheduleState({ scheduleName: paused.name, state: 'STARTED', preserveIfPaused: false })).unwrap();
        expect(result.state).toBe('STARTED');
    });
    it('should not affect a non-paused schedule when preserveIfPaused is set', async () => {
        const started = await recurring({ scheduler, state: 'STARTED' });
        const result = (await scheduler.setScheduleState({ scheduleName: started.name, state: 'STARTED', preserveIfPaused: true })).unwrap();
        expect(result.state).toBe('STARTED');
    });
    it('should leave a paused schedule paused when deleting with preserveIfPaused', async () => {
        const paused = await recurring({ scheduler, state: 'PAUSED' });
        const result = (await scheduler.setScheduleState({ scheduleName: paused.name, state: 'DELETED', preserveIfPaused: true })).unwrap();
        expect(result.state).toBe('PAUSED');
    });
    it('should delete a paused schedule when preserveIfPaused is not set', async () => {
        const paused = await recurring({ scheduler, state: 'PAUSED' });
        const result = (await scheduler.setScheduleState({ scheduleName: paused.name, state: 'DELETED' })).unwrap();
        expect(result.state).toBe('DELETED');
    });
    it('should cancel tasks if schedule is deleted', async () => {
        const schedule = await recurring({ scheduler });
        await immediate(scheduler, { schedule });
        const deleted = (await scheduler.setScheduleState({ scheduleName: schedule.name, state: 'DELETED' })).unwrap();
        expect(deleted.state).toBe('DELETED');
        const [task] = (await scheduler.searchTasks({ scheduleId: schedule.id })).unwrap();
        expect(task?.state).toBe('CANCELLED');
        expect(callbacks.CANCELLED).toHaveBeenCalledOnce();
        expect(deleted.lastScheduledTaskId).toBe(task?.id);
        expect(deleted.lastScheduledTaskState).toBe('CANCELLED');
    });
    it('should set the state of many schedules in one call', async () => {
        const a = await recurring({ scheduler, state: 'STARTED' });
        const b = await recurring({ scheduler, state: 'PAUSED' });

        const res = await scheduler.setScheduleStates({ scheduleNames: [a.name, b.name], state: 'DELETED' });
        expect(res.isOk()).toBe(true);

        const found = (await scheduler.searchSchedules({ names: [a.name, b.name], limit: 2 })).unwrap();
        expect(found.map((s) => s.state).sort()).toEqual(['DELETED', 'DELETED']);
    });
    it('should treat a missing schedule as success when setting states in bulk', async () => {
        const a = await recurring({ scheduler, state: 'STARTED' });

        const res = await scheduler.setScheduleStates({ scheduleNames: [a.name, 'does-not-exist'], state: 'DELETED' });

        expect(res.isOk()).toBe(true);
        const [deleted] = (await scheduler.searchSchedules({ names: [a.name], limit: 1 })).unwrap();
        expect(deleted?.state).toBe('DELETED');
    });
    it('should cancel running tasks when bulk-deleting schedules', async () => {
        const schedule = await recurring({ scheduler });
        await immediate(scheduler, { schedule });

        const res = await scheduler.setScheduleStates({ scheduleNames: [schedule.name], state: 'DELETED' });
        expect(res.isOk()).toBe(true);

        const [task] = (await scheduler.searchTasks({ scheduleId: schedule.id })).unwrap();
        expect(task?.state).toBe('CANCELLED');
    });
    it('should update schedule frequency', async () => {
        const schedule = await recurring({ scheduler });
        const newFrequency = 1_800_000;
        const updated = (await scheduler.setScheduleFrequency({ scheduleName: schedule.name, frequencyMs: newFrequency })).unwrap();
        expect(updated.frequencyMs).toBe(newFrequency);
        expect(updated.nextExecutionAt).toEqual(new Date(updated.startsAt.getTime() + newFrequency));
    });
    it('should search schedules by name', async () => {
        const schedule = await recurring({ scheduler });
        const found = (await scheduler.searchSchedules({ names: [schedule.name], limit: 1 })).unwrap();
        expect(found.length).toBe(1);
        expect(found[0]?.id).toBe(schedule.id);
    });

    describe('at', () => {
        it('should create a task in CREATED state with the given startsAfter', async () => {
            const startsAfter = new Date(Date.now() + 60_000);
            const task = await at(scheduler, { startsAfter });
            expect(task.state).toBe('CREATED');
            expect(task.startsAfter).toBeWithinMs(startsAfter, 1_000);
        });
        it('should not be dequeue-able before startsAfter', async () => {
            const task = await at(scheduler, { startsAfter: new Date(Date.now() + 60_000) });
            const dequeued = (await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
            expect(dequeued.length).toBe(0);
        });
        it('should become dequeue-able once startsAfter has passed', async () => {
            const delayMs = 1_000;
            const task = await at(scheduler, { startsAfter: new Date(Date.now() + delayMs) });
            expect((await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap().length).toBe(0);
            await new Promise((resolve) => setTimeout(resolve, delayMs + 300));
            expect((await scheduler.dequeue({ groupKeyPattern: task.groupKey, limit: 1 })).unwrap().length).toBe(1);
        });
    });

    describe('immediateBatch', () => {
        it('should create a batch of tasks', async () => {
            const groupKey = nanoid();
            const propsList = [batchProps({ groupKey }), batchProps({ groupKey }), batchProps({ groupKey })];
            const { created, discarded } = (await scheduler.immediateBatch(propsList)).unwrap();
            expect(created).toHaveLength(3);
            expect(created.map((t) => t.name).sort()).toEqual(propsList.map((p) => p.name).sort());
            expect(created.every((t) => t.state === 'CREATED')).toBe(true);
            expect(discarded).toEqual([]);
            expect(callbacks.CREATED).toHaveBeenCalledTimes(3);
        });
        it('should report a duplicate as discarded without failing the whole batch', async () => {
            const groupKey = nanoid();
            const existing = batchProps({ groupKey });
            (await scheduler.immediate(existing)).unwrap();
            callbacks.CREATED.mockReset();

            const newProp = batchProps({ groupKey });
            const { created, discarded } = (await scheduler.immediateBatch([existing, newProp])).unwrap();
            expect(created.map((t) => t.name)).toEqual([newProp.name]);
            expect(discarded.map((d) => ({ name: d.props.name, reason: d.reason }))).toEqual([{ name: existing.name, reason: 'duplicate' }]);
            expect(callbacks.CREATED).toHaveBeenCalledOnce();
        });
        it('should return empty created/discarded for an empty batch', async () => {
            const res = (await scheduler.immediateBatch([])).unwrap();
            expect(res).toEqual({ created: [], discarded: [] });
        });
    });

    it.each([undefined, 2])('should return a cap error with the effective cap (override: %s)', async (override) => {
        const onEvent = vi.fn();
        const localScheduler = new Scheduler({
            db: dbClient.db,
            on: callbacks,
            onError: () => {},
            onEvent,
            config: { ...defaultSchedulerConfig, limits: { ...defaultSchedulerConfig.limits, groupTaskCap: 1 } }
        });
        try {
            const groupKey = nanoid();
            if (override !== undefined) {
                (await groupOverrides.upsert(dbClient.db, { groupKey, taskCap: override })).unwrap();
            }
            const cap = override ?? 1;
            for (let i = 0; i < cap; i++) {
                (await localScheduler.immediate(batchProps({ groupKey }))).unwrap();
            }
            callbacks.CREATED.mockClear();

            const result = await localScheduler.immediate(batchProps({ groupKey }));

            expect(result.isErr()).toBe(true);
            if (result.isErr()) {
                expect(isTaskCapExceededError(result.error)).toBe(true);
                expect(result.error).toMatchObject({ groupKey, cap });
            }
            expect(callbacks.CREATED).not.toHaveBeenCalled();
            expect(onEvent).toHaveBeenCalledWith({ type: 'task_dropped', groupKey, count: 1, reason: 'task_cap' });
        } finally {
            await localScheduler.stop();
        }
    });

    it('should not propagate errors thrown by the onEvent handler', async () => {
        const throwingOnEvent = vi.fn(() => {
            throw new Error('error from onEvent');
        });
        const localScheduler = new Scheduler({
            db: dbClient.db,
            on: { CREATED: () => {}, STARTED: () => {}, SUCCEEDED: () => {}, FAILED: () => {}, EXPIRED: () => {}, CANCELLED: () => {} },
            onError: () => {},
            onEvent: throwingOnEvent,
            config: { ...defaultSchedulerConfig, limits: { ...defaultSchedulerConfig.limits, groupTaskCap: 1 } }
        });
        const groupKey = nanoid();
        await immediate(localScheduler, { taskProps: { groupKey } });

        // Second task in the same group exceeds groupTaskCap=1 -> Scheduler.immediate fires onEvent.
        // The handler throws; the Scheduler must isolate that throw and return a normal Err.
        const second = await localScheduler.immediate({
            name: nanoid(),
            payload: {},
            groupKey,
            groupMaxConcurrency: 0,
            retryMax: 1,
            retryCount: 0,
            createdToStartedTimeoutSecs: 3600,
            startedToCompletedTimeoutSecs: 3600,
            heartbeatTimeoutSecs: 600,
            ownerKey: null,
            retryKey: null
        });
        expect(throwingOnEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'task_dropped', groupKey }));
        expect(second.isErr()).toBe(true);
        if (second.isErr()) {
            expect(String(second.error)).not.toContain('error from onEvent');
        }
        await localScheduler.stop();
    });

    describe('debounce', () => {
        const ttlMs = 60_000;

        async function debounceKey(key: string): Promise<DBDebounceKey | undefined> {
            const rows = await dbClient.db.from<DBDebounceKey>(DEBOUNCE_KEYS_TABLE).where('key', key).select<DBDebounceKey[]>('*');
            return rows[0];
        }

        async function debounceKeyRowVersion(key: string): Promise<string | undefined> {
            const rows = await dbClient.db.from(DEBOUNCE_KEYS_TABLE).where('key', key).select<{ ctid: string }[]>(dbClient.db.raw('ctid::text'));
            return rows[0]?.ctid;
        }

        async function tasksInGroup(groupKey: string): Promise<Task[]> {
            return (await scheduler.searchTasks({ groupKey })).unwrap();
        }

        it('should create a task and no debounce key without the option', async () => {
            const props = batchProps();
            const res = (await scheduler.immediate(props)).unwrap();

            expect(res.debounced).toBe(false);
            expect(res.task).toMatchObject({ name: props.name, groupKey: props.groupKey, state: 'CREATED' });
            expect(callbacks.CREATED).toHaveBeenCalledOnce();
            expect(await dbClient.db.from(DEBOUNCE_KEYS_TABLE).where('task_id', res.task.id)).toStrictEqual([]);
        });

        it('should create a task that takes a free key', async () => {
            const key = nanoid();
            const props = batchProps();

            const res = (await scheduler.immediate(props, { debounce: { key, ttlMs } })).unwrap();

            expect(res.debounced).toBe(false);
            expect(res.task).toMatchObject({ name: props.name, groupKey: props.groupKey, state: 'CREATED' });
            expect(callbacks.CREATED).toHaveBeenCalledOnce();
            const row = await debounceKey(key);
            expect(row?.task_id).toBe(res.task.id);
            const remainingMs = (row?.expires_at.getTime() ?? 0) - Date.now();
            expect(remainingMs).toBeGreaterThan(ttlMs - 10_000);
            expect(remainingMs).toBeLessThanOrEqual(ttlMs + 10_000);
        });

        it.each(['CREATED', 'STARTED', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'] as const)(
            'should return the existing task when it is %s',
            async (state) => {
                const key = nanoid();
                const groupKey = nanoid();
                const first = (await scheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs } })).unwrap();
                if (state !== 'CREATED') {
                    (await scheduler.dequeue({ groupKeyPattern: groupKey, limit: 1 })).unwrap();
                }
                if (state === 'SUCCEEDED') {
                    (await scheduler.succeed({ taskId: first.task.id, output: { foo: 'bar' } })).unwrap();
                } else if (state === 'FAILED') {
                    (await scheduler.fail({ taskId: first.task.id, error: { message: 'failure happened' } })).unwrap();
                } else if (state === 'CANCELLED') {
                    (await scheduler.cancel({ taskId: first.task.id, reason: { message: 'cancelled' } })).unwrap();
                } else if (state === 'EXPIRED') {
                    await dbClient.db.from(TASKS_TABLE).where('id', first.task.id).update({ state: 'EXPIRED' });
                }
                const claimed = await debounceKey(key);
                const rowVersion = await debounceKeyRowVersion(key);
                // Cancelling a started task creates an abort task in the same group.
                const tasksBefore = await tasksInGroup(groupKey);
                callbacks.CREATED.mockClear();

                const second = (await scheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs } })).unwrap();

                expect(second.debounced).toBe(true);
                expect(second.task).toMatchObject({ id: first.task.id, name: first.task.name, retryKey: first.task.retryKey, state });
                expect(callbacks.CREATED).not.toHaveBeenCalled();
                expect(await tasksInGroup(groupKey)).toStrictEqual(tasksBefore);
                expect(await debounceKey(key)).toStrictEqual(claimed);
                expect(await debounceKeyRowVersion(key)).toBe(rowVersion);
            }
        );

        it('should create a new task and move the key once the TTL has passed', async () => {
            const key = nanoid();
            const groupKey = nanoid();
            const first = (await scheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs: 1 } })).unwrap();
            await new Promise((resolve) => setTimeout(resolve, 20));

            const second = (await scheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs } })).unwrap();

            expect(second.debounced).toBe(false);
            expect(second.task.id).not.toBe(first.task.id);
            expect(await tasksInGroup(groupKey)).toHaveLength(2);
            const row = await debounceKey(key);
            expect(row?.task_id).toBe(second.task.id);
            expect(row?.expires_at.getTime() ?? 0).toBeGreaterThan(Date.now());
        });

        it('should fail when the task that holds a live key no longer exists', async () => {
            const key = nanoid();
            const groupKey = nanoid();
            const holderId = '00000000-0000-0000-0000-000000000000';
            await dbClient.db.from<DBDebounceKey>(DEBOUNCE_KEYS_TABLE).insert({ key, task_id: holderId, expires_at: new Date(Date.now() + ttlMs) });

            const result = await scheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs } });

            expect(result.isErr() && result.error.message).toBe(`Debounce key '${key}' is held by a task that no longer exists`);
            expect(callbacks.CREATED).not.toHaveBeenCalled();
            expect(await tasksInGroup(groupKey)).toHaveLength(0);
            expect((await debounceKey(key))?.task_id).toBe(holderId);
        });

        it('should not create a task with a TTL above the limit', async () => {
            const key = nanoid();
            const groupKey = nanoid();
            const maxTtlMs = defaultSchedulerConfig.limits.debounceKeyMaxTtlMs;

            const result = await scheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs: maxTtlMs + 1 } });

            expect(result.isErr() && result.error.message).toBe(`Debounce TTL must be at most ${maxTtlMs} ms`);
            expect(callbacks.CREATED).not.toHaveBeenCalled();
            expect(await tasksInGroup(groupKey)).toHaveLength(0);
            expect(await debounceKey(key)).toBeUndefined();
        });

        it('should accept a TTL at the limit', async () => {
            const key = nanoid();

            const res = (await scheduler.immediate(batchProps(), { debounce: { key, ttlMs: defaultSchedulerConfig.limits.debounceKeyMaxTtlMs } })).unwrap();

            expect(res.debounced).toBe(false);
            expect((await debounceKey(key))?.task_id).toBe(res.task.id);
        });

        it('should not start when a debounce key could outlive its task', () => {
            const retentionMs = defaultSchedulerConfig.daemons.cleaningOlderThanDays * 24 * 60 * 60 * 1000;

            expect(
                () =>
                    new Scheduler({
                        db: dbClient.db,
                        on: callbacks,
                        onError: () => {},
                        config: { ...defaultSchedulerConfig, limits: { ...defaultSchedulerConfig.limits, debounceKeyMaxTtlMs: retentionMs } }
                    })
            ).toThrow('limits.debounceKeyMaxTtlMs must be shorter than daemons.cleaningOlderThanDays');
        });

        it('should create one task per key', async () => {
            const groupKey = nanoid();

            const a = (await scheduler.immediate(batchProps({ groupKey }), { debounce: { key: nanoid(), ttlMs } })).unwrap();
            const b = (await scheduler.immediate(batchProps({ groupKey }), { debounce: { key: nanoid(), ttlMs } })).unwrap();

            expect(a.debounced).toBe(false);
            expect(b.debounced).toBe(false);
            expect(b.task.id).not.toBe(a.task.id);
            expect(await tasksInGroup(groupKey)).toHaveLength(2);
        });

        it('should not run a schedule with a debounce key', async () => {
            const key = nanoid();
            const schedule = await recurring({ scheduler });

            const result = await scheduler.immediate({ scheduleName: schedule.name, extra: {} }, { debounce: { key, ttlMs } });

            expect(result.isErr() && result.error.message).toBe('Debounce is not supported for schedule runs');
            expect(callbacks.CREATED).not.toHaveBeenCalled();
            expect(await debounceKey(key)).toBeUndefined();
        });

        it('should not create a task that has both a debounce key and retries', async () => {
            const key = nanoid();
            const groupKey = nanoid();

            const result = await scheduler.immediate(batchProps({ groupKey, retryMax: 1 }), { debounce: { key, ttlMs } });

            expect(result.isErr() && result.error.message).toBe('Debounce is not supported for tasks with retries');
            expect(callbacks.CREATED).not.toHaveBeenCalled();
            expect(await tasksInGroup(groupKey)).toHaveLength(0);
            expect(await debounceKey(key)).toBeUndefined();
        });

        it('should leave the key untouched when the group is at its task cap', async () => {
            const localScheduler = new Scheduler({
                db: dbClient.db,
                on: callbacks,
                onError: () => {},
                config: { ...defaultSchedulerConfig, limits: { ...defaultSchedulerConfig.limits, groupTaskCap: 1 } }
            });
            try {
                const key = nanoid();
                const groupKey = nanoid();
                (await localScheduler.immediate(batchProps({ groupKey }))).unwrap();

                const result = await localScheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs } });

                expect(result.isErr() && isTaskCapExceededError(result.error)).toBe(true);
                expect(await debounceKey(key)).toBeUndefined();
            } finally {
                await localScheduler.stop();
            }
        });

        it('should return the task that holds the key when the group is at its task cap', async () => {
            const localScheduler = new Scheduler({
                db: dbClient.db,
                on: callbacks,
                onError: () => {},
                config: { ...defaultSchedulerConfig, limits: { ...defaultSchedulerConfig.limits, groupTaskCap: 1 } }
            });
            try {
                const key = nanoid();
                const groupKey = nanoid();
                const first = (await localScheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs } })).unwrap();

                const second = (await localScheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs } })).unwrap();

                expect(second.debounced).toBe(true);
                expect(second.task).toMatchObject({ id: first.task.id, retryKey: first.task.retryKey });
                expect(await tasksInGroup(groupKey)).toHaveLength(1);
            } finally {
                await localScheduler.stop();
            }
        });

        it('should take the key when the cleanup deletes it while the claim waits on its row', async () => {
            const key = nanoid();
            const groupKey = nanoid();
            await dbClient.db
                .from<DBDebounceKey>(DEBOUNCE_KEYS_TABLE)
                .insert({ key, task_id: '00000000-0000-0000-0000-000000000000', expires_at: new Date(Date.now() - 60_000) });
            // The row lock makes the claim wait for the delete, whichever of the two reaches Postgres first.
            const deleter = await dbClient.db.transaction();
            await deleter.from(DEBOUNCE_KEYS_TABLE).where('key', key).forUpdate();
            let deleted: Promise<void> | undefined;
            const deleteOnClaim = ({ sql }: { sql: string }) => {
                if (!deleted && sql.includes(DEBOUNCE_KEYS_TABLE) && sql.includes('ON CONFLICT')) {
                    deleted = deleter
                        .from(DEBOUNCE_KEYS_TABLE)
                        .where('key', key)
                        .del()
                        .then(async () => {
                            await deleter.commit();
                        });
                }
            };
            dbClient.db.on('query', deleteOnClaim);

            try {
                const res = (await scheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs } })).unwrap();

                expect(deleted).toBeDefined();
                await deleted;
                expect(res.debounced).toBe(false);
                expect(res.task).toMatchObject({ groupKey, state: 'CREATED' });
                expect(await tasksInGroup(groupKey)).toHaveLength(1);
                expect((await debounceKey(key))?.task_id).toBe(res.task.id);
            } finally {
                dbClient.db.off('query', deleteOnClaim);
                if (!deleted) {
                    await deleter.rollback();
                }
            }
        });

        it.each(['free', 'expired'] as const)('should create exactly one task for concurrent calls on a key that is %s', async (keyState) => {
            const key = nanoid();
            const groupKey = nanoid();
            if (keyState === 'expired') {
                (await scheduler.immediate(batchProps({ groupKey: nanoid() }), { debounce: { key, ttlMs: 1 } })).unwrap();
                await new Promise((resolve) => setTimeout(resolve, 20));
            }
            callbacks.CREATED.mockClear();

            const results = await Promise.all(Array.from({ length: 20 }, () => scheduler.immediate(batchProps({ groupKey }), { debounce: { key, ttlMs } })));

            const created = results.map((r) => r.unwrap());
            const tasks = await tasksInGroup(groupKey);
            expect(tasks).toHaveLength(1);
            expect(created.filter((c) => !c.debounced)).toHaveLength(1);
            expect(new Set(created.map((c) => c.task.id))).toStrictEqual(new Set(tasks.map((t) => t.id)));
            expect(callbacks.CREATED).toHaveBeenCalledOnce();
            expect((await debounceKey(key))?.task_id).toBe(tasks[0]?.id);
        });
    });
});

function batchProps(overrides: Partial<TaskProps> = {}): Parameters<Scheduler['immediateBatch']>[0][number] {
    return {
        name: overrides.name || nanoid(),
        payload: overrides.payload || {},
        groupKey: overrides.groupKey || nanoid(),
        groupMaxConcurrency: overrides.groupMaxConcurrency ?? 0,
        retryMax: overrides.retryMax ?? 0,
        retryCount: overrides.retryCount ?? 0,
        createdToStartedTimeoutSecs: overrides.createdToStartedTimeoutSecs ?? 3600,
        startedToCompletedTimeoutSecs: overrides.startedToCompletedTimeoutSecs ?? 3600,
        heartbeatTimeoutSecs: overrides.heartbeatTimeoutSecs ?? 600,
        ownerKey: overrides.ownerKey ?? null,
        retryKey: overrides.retryKey ?? null
    };
}

async function at(
    scheduler: Scheduler,
    { startsAfter, taskProps }: { startsAfter: Date; taskProps?: Partial<Omit<TaskProps, 'startsAfter' | 'scheduleId'>> }
): Promise<Task> {
    return (
        await scheduler.at({
            name: taskProps?.name || nanoid(),
            payload: taskProps?.payload || {},
            groupKey: taskProps?.groupKey || nanoid(),
            groupMaxConcurrency: taskProps?.groupMaxConcurrency || 0,
            retryMax: taskProps?.retryMax ?? 1,
            retryCount: taskProps?.retryCount || 0,
            createdToStartedTimeoutSecs: taskProps?.createdToStartedTimeoutSecs || 3600,
            startedToCompletedTimeoutSecs: taskProps?.startedToCompletedTimeoutSecs || 3600,
            heartbeatTimeoutSecs: taskProps?.heartbeatTimeoutSecs || 600,
            ownerKey: taskProps?.ownerKey || null,
            retryKey: taskProps?.retryKey || null,
            startsAfter
        })
    ).unwrap().task;
}

async function recurring({ scheduler, state = 'PAUSED' }: { scheduler: Scheduler; state?: Exclude<ScheduleState, 'DELETED'> }): Promise<Schedule> {
    const recurringProps = {
        name: nanoid(),
        state,
        startsAt: new Date(),
        frequencyMs: 900_000,
        payload: { foo: 'bar' },
        groupKey: nanoid(),
        retryMax: 0,
        retryCount: 0,
        createdToStartedTimeoutSecs: 3600,
        startedToCompletedTimeoutSecs: 3600,
        heartbeatTimeoutSecs: 600,
        lastScheduledTaskId: null,
        lastScheduledTaskState: null
    };
    return (await scheduler.recurring(recurringProps)).unwrap();
}

async function immediate(
    scheduler: Scheduler,
    props?:
        | {
              taskProps?: Partial<Omit<TaskProps, 'startsAfter'>>;
              scheduling?: 'immediate';
          }
        | { schedule: Schedule }
): Promise<Task> {
    let taskProps;
    if (props && 'schedule' in props) {
        taskProps = {
            scheduleName: props.schedule.name,
            extra: {}
        };
    } else {
        taskProps = {
            name: props?.taskProps?.name || nanoid(),
            payload: props?.taskProps?.payload || {},
            groupKey: props?.taskProps?.groupKey || nanoid(),
            groupMaxConcurrency: props?.taskProps?.groupMaxConcurrency || 0,
            retryMax: props?.taskProps?.retryMax || 1,
            retryCount: props?.taskProps?.retryCount || 0,
            createdToStartedTimeoutSecs: props?.taskProps?.createdToStartedTimeoutSecs || 3600,
            startedToCompletedTimeoutSecs: props?.taskProps?.startedToCompletedTimeoutSecs || 3600,
            heartbeatTimeoutSecs: props?.taskProps?.heartbeatTimeoutSecs || 600,
            ownerKey: props?.taskProps?.ownerKey || null,
            retryKey: props?.taskProps?.retryKey || null
        };
    }
    return (await scheduler.immediate(taskProps)).unwrap().task;
}
