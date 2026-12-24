import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { nanoid } from '@nangohq/utils';

import { getTestDbClient } from '../db/helpers.test.js';
import { DuplicateTaskNameError, isDuplicateTaskNameError } from '../errors.js';
import { taskStates } from '../types.js';
import * as groupOverrides from './groupOverrides.js';
import * as tasks from './tasks.js';

import type { Task, TaskState } from '../types.js';
import type { knex } from 'knex';

const props = {
    name: 'Test Task',
    payload: { foo: 'bar' },
    groupKey: nanoid(),
    groupMaxConcurrency: 0,
    retryMax: 3,
    retryCount: 1,
    startsAfter: new Date(),
    createdToStartedTimeoutSecs: 10,
    startedToCompletedTimeoutSecs: 20,
    heartbeatTimeoutSecs: 5,
    scheduleId: null,
    retryKey: '00000000-0000-0000-0000-000000000000',
    ownerKey: 'ownerA'
};

describe('Task', () => {
    const dbClient = getTestDbClient('scheduler_tasks');
    const db = dbClient.db;
    beforeEach(async () => {
        await dbClient.migrate();
    });

    afterEach(async () => {
        await dbClient.clearDatabase();
    });

    // Close the knex pool. Nine of these suites leak one otherwise, which exhausts Postgres
    // once they share a process with the rest of the suite.
    afterAll(async () => {
        await dbClient.destroy();
    });

    it('should be successfully created', async () => {
        const res = (await tasks.create(db, [props])).unwrap();
        expect(res.created[0]).toMatchObject({
            id: expect.any(String),
            name: props.name,
            payload: props.payload,
            groupKey: props.groupKey,
            groupMaxConcurrency: props.groupMaxConcurrency,
            retryMax: props.retryMax,
            retryCount: props.retryCount,
            startsAfter: expect.toBeIsoDateTimezone(),
            createdAt: expect.toBeIsoDateTimezone(),
            createdToStartedTimeoutSecs: props.createdToStartedTimeoutSecs,
            startedToCompletedTimeoutSecs: props.startedToCompletedTimeoutSecs,
            state: 'CREATED',
            lastStateTransitionAt: expect.toBeIsoDateTimezone(),
            lastHeartbeatAt: expect.toBeIsoDateTimezone(),
            output: null,
            terminated: false,
            scheduleId: props.scheduleId,
            retryKey: props.retryKey,
            ownerKey: props.ownerKey
        });
    });
    it('should create multiple tasks', async () => {
        const n = 1200;
        const taskProps = Array.from({ length: n }, (_, i) => ({ ...props, name: `n=${i}` }));
        const res = (await tasks.create(db, taskProps)).unwrap();
        expect(res.created).toHaveLength(n);
    });
    it('should not create tasks exceeding the cap', async () => {
        const groupTaskCap = 1;
        const res = (
            await tasks.create(
                db,
                [
                    { ...props, name: 'Not capped' },
                    { ...props, name: 'Capped' },
                    { ...props, groupKey: nanoid(), name: 'Also not capped' }
                ],
                { groupTaskCap }
            )
        ).unwrap();
        expect(res.created.map((t) => t.name).sort()).toEqual(['Also not capped', 'Not capped']);
        expect(res.discarded.map((d) => ({ name: d.props.name, reason: d.reason }))).toEqual([{ name: 'Capped', reason: 'capped' }]);
    });
    it('should override the task cap independently for an existing group', async () => {
        const groupKey = nanoid();
        const defaultGroupKey = nanoid();
        const groupMaxConcurrency = 5;
        const initial = (
            await tasks.create(
                db,
                [
                    { ...props, groupKey, groupMaxConcurrency, name: 'Override 1' },
                    { ...props, groupKey: defaultGroupKey, groupMaxConcurrency, name: 'Default 1' }
                ],
                { groupTaskCap: 1 }
            )
        ).unwrap();
        expect(initial.created).toHaveLength(2);

        (await groupOverrides.upsert(db, { groupKey, taskCap: 2 })).unwrap();
        (await groupOverrides.upsert(db, { groupKey, maxConcurrency: 3 })).unwrap();

        const res = (
            await tasks.create(
                db,
                [
                    { ...props, groupKey, groupMaxConcurrency, name: 'Override 2' },
                    { ...props, groupKey, groupMaxConcurrency, name: 'Override capped' },
                    { ...props, groupKey: defaultGroupKey, groupMaxConcurrency, name: 'Default capped' }
                ],
                { groupTaskCap: 1 }
            )
        ).unwrap();

        expect(res.created.map((task) => task.name)).toEqual(['Override 2']);
        expect(res.discarded.map((discarded) => discarded.props.name)).toEqual(['Override capped', 'Default capped']);
        expect(res.created[0]?.groupMaxConcurrency).toBe(3);
        expect(res.discarded).toMatchObject([
            { reason: 'capped', error: { name: 'TaskCapExceededError', groupKey, cap: 2 } },
            { reason: 'capped', error: { name: 'TaskCapExceededError', groupKey: defaultGroupKey, cap: 1 } }
        ]);

        (await groupOverrides.upsert(db, { groupKey, taskCap: null })).unwrap();
        const afterClear = (await tasks.create(db, [{ ...props, groupKey, groupMaxConcurrency, name: 'Global cap' }], { groupTaskCap: 3 })).unwrap();
        expect(afterClear.created[0]).toMatchObject({ name: 'Global cap', groupMaxConcurrency: 3 });
    });
    it('should error on unique-name collision', async () => {
        const name = `dup-${nanoid()}`;
        const first = await tasks.create(db, [{ ...props, name }]);
        expect(first.isOk()).toBe(true);

        const second = await tasks.create(db, [{ ...props, name }]);
        expect(second.isErr()).toBe(true);
        if (second.isErr()) {
            expect(isDuplicateTaskNameError(second.error)).toBe(true);
        }
    });
    it('should skip duplicates and report them as discarded when onConflict is "skip"', async () => {
        const existingName = `existing-${nanoid()}`;
        (await tasks.create(db, [{ ...props, name: existingName }])).unwrap();

        const newName = `new-${nanoid()}`;
        const res = (
            await tasks.create(
                db,
                [
                    { ...props, name: existingName },
                    { ...props, name: newName }
                ],
                { onConflict: 'skip' }
            )
        ).unwrap();
        expect(res.created).toHaveLength(1);
        expect(res.created[0]?.name).toBe(newName);
        expect(res.discarded.map((d) => ({ name: d.props.name, reason: d.reason }))).toEqual([{ name: existingName, reason: 'duplicate' }]);
        expect(res.discarded[0]).toMatchObject({ error: expect.any(DuplicateTaskNameError) });
    });
    it('should distinguish capped from duplicate discards when onConflict is "skip"', async () => {
        const groupKey = nanoid();
        const seedName = `seed-${nanoid()}`;
        (await tasks.create(db, [{ ...props, groupKey, name: seedName }])).unwrap();

        // cap=2, group already has 1 → only 1 more slot. The first prop (dupName, a known duplicate)
        // takes that slot but conflicts at INSERT; the second prop (cappedName) is dropped by the cap
        // before reaching the INSERT; the third (okName, fresh group) succeeds.
        const dupName = seedName;
        const cappedName = `capped-${nanoid()}`;
        const okName = `ok-${nanoid()}`;
        const res = (
            await tasks.create(
                db,
                [
                    { ...props, groupKey, name: dupName },
                    { ...props, groupKey, name: cappedName },
                    { ...props, groupKey: nanoid(), name: okName }
                ],
                { groupTaskCap: 2, onConflict: 'skip' }
            )
        ).unwrap();
        expect(res.created.map((t) => t.name)).toEqual([okName]);
        const discarded = res.discarded.map((d) => ({ name: d.props.name, reason: d.reason })).sort((a, b) => a.name.localeCompare(b.name));
        expect(discarded).toEqual([
            { name: cappedName, reason: 'capped' },
            { name: dupName, reason: 'duplicate' }
        ]);
    });
    it('should have their heartbeat updated', async () => {
        const t = await startTask(db);
        await new Promise((resolve) => void setTimeout(resolve, 20));
        const updated = (await tasks.heartbeat(db, t.id)).unwrap();
        expect(updated.lastHeartbeatAt.getTime()).toBeGreaterThan(t.lastHeartbeatAt.getTime());
    });
    it('should transition between valid states and error when transitioning between invalid states', async () => {
        const doTransition = async ({ taskId, newState }: { taskId: string; newState: TaskState }) => {
            return newState === 'CREATED' || newState === 'STARTED'
                ? await tasks.transitionState(db, { taskId, newState })
                : await tasks.transitionState(db, { taskId, newState, output: { foo: 'bar' } });
        };
        for (const from of taskStates) {
            for (const to of taskStates) {
                const t = await createTaskWithState(db, from);
                if (tasks.validTaskStateTransitions.find((v) => v.from === from && v.to === to)) {
                    // sleep to ensure lastStateTransitionAt is different from the previous state
                    await new Promise((resolve) => void setTimeout(resolve, 10));
                    const updated = await doTransition({ taskId: t.id, newState: to });
                    expect(updated.unwrap().state).toBe(to);
                    expect(updated.unwrap().lastStateTransitionAt.getTime()).toBeGreaterThan(t.lastStateTransitionAt.getTime());
                } else {
                    const updated = await doTransition({ taskId: t.id, newState: to });
                    expect(updated.isErr(), `transition from ${from} to ${to} failed`).toBe(true);
                }
            }
        }
    });
    it('should not overwrite a state committed concurrently after validation', async () => {
        const t = await startTask(db);
        // expire the task in a transaction that holds the row lock until committed
        const expirer = await db.transaction();
        await expirer.from(tasks.TASKS_TABLE).where('id', t.id).update({ state: 'EXPIRED', terminated: true });
        const expirerPid = (await expirer.raw<{ rows: { pid: number }[] }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
        // succeed reads STARTED, validates, then waits on the row lock
        const succeeding = tasks.transitionState(db, { taskId: t.id, newState: 'SUCCEEDED', output: true });
        // only commit once the update is blocked by the expirer, so validation has already seen STARTED
        for (;;) {
            const blocked = await db.raw<{ rows: unknown[] }>('SELECT pid FROM pg_stat_activity WHERE ? = ANY(pg_blocking_pids(pid))', [expirerPid]);
            if (blocked.rows.length > 0) {
                break;
            }
            await new Promise((resolve) => void setTimeout(resolve, 10));
        }
        await expirer.commit();

        expect((await succeeding).isErr()).toBe(true);
        expect((await tasks.get(db, t.id)).unwrap().state).toBe('EXPIRED');
    });
    it('should be dequeued', async () => {
        const t0 = await createTask(db, { groupKey: nanoid() });
        const t1 = await createTask(db);
        const t2 = await createTask(db, { groupKey: t1.groupKey });
        await createTask(db, { groupKey: t0.groupKey });
        await createTask(db, { groupKey: t1.groupKey });

        let dequeued = (await tasks.dequeue(db, { groupKeyPattern: t1.groupKey, limit: 2 })).unwrap();
        expect(dequeued).toHaveLength(2);
        expect(dequeued[0]).toMatchObject({ id: t1.id, state: 'STARTED' });
        expect(dequeued[1]).toMatchObject({ id: t2.id, state: 'STARTED' });

        dequeued = (await tasks.dequeue(db, { groupKeyPattern: t1.groupKey, limit: 2 })).unwrap();
        expect(dequeued).toHaveLength(1); // only one task left

        dequeued = (await tasks.dequeue(db, { groupKeyPattern: t1.groupKey, limit: 1 })).unwrap();
        expect(dequeued).toHaveLength(0); // no tasks left
    });
    it('should be dequeued by group key pattern', async () => {
        const t0 = await createTask(db, { groupKey: 'A:B:C' });
        const t1 = await createTask(db, { groupKey: 'A:B:D' });
        await createTask(db, { groupKey: 'A:X:Y' });
        await createTask(db, { groupKey: 'Z:A:B' });

        const dequeued = (await tasks.dequeue(db, { groupKeyPattern: 'A:B*', limit: 10 })).unwrap();
        expect(dequeued).toHaveLength(2);
        expect(dequeued[0]).toMatchObject({ id: t0.id, state: 'STARTED' });
        expect(dequeued[1]).toMatchObject({ id: t1.id, state: 'STARTED' });
    });
    it('should not be dequeued if startsAfter is in the future', async () => {
        const tomorrow = (() => {
            const date = new Date();
            date.setDate(date.getDate() + 1);
            return date;
        })();
        const task = await createTask(db, { startsAfter: tomorrow });
        const dequeued = (await tasks.dequeue(db, { groupKeyPattern: task.groupKey, limit: 1 })).unwrap();
        expect(dequeued).toHaveLength(0);
    });
    it('should be dequeued according to group max concurrency', async () => {
        const groupKey = nanoid();
        const groupMaxConcurrency = 2;
        const t0 = await createTask(db, { groupKey, groupMaxConcurrency });
        const t1 = await createTask(db, { groupKey, groupMaxConcurrency });

        let dequeued = (await tasks.dequeue(db, { groupKeyPattern: groupKey, limit: 10 })).unwrap();
        expect(dequeued).toHaveLength(2);
        expect(dequeued[0]).toMatchObject({ id: t0.id, state: 'STARTED' });
        expect(dequeued[1]).toMatchObject({ id: t1.id, state: 'STARTED' });

        // group has reached its max concurrency, so no more tasks should be dequeued
        const t2 = await createTask(db, { groupKey, groupMaxConcurrency });
        dequeued = (await tasks.dequeue(db, { groupKeyPattern: groupKey, limit: 10 })).unwrap();
        expect(dequeued).toHaveLength(0);

        // dequeuing tasks with different group key should not be affected
        const t3 = await createTask(db, { groupKey: nanoid(), groupMaxConcurrency });
        dequeued = (await tasks.dequeue(db, { groupKeyPattern: t3.groupKey, limit: 10 })).unwrap();
        expect(dequeued).toHaveLength(1);
        expect(dequeued[0]).toMatchObject({ id: t3.id, state: 'STARTED' });

        // tasks now completes
        await succeedTask(db, t0.id);
        await succeedTask(db, t1.id);

        // group should be able to dequeue again
        dequeued = (await tasks.dequeue(db, { groupKeyPattern: groupKey, limit: 10 })).unwrap();
        expect(dequeued).toHaveLength(1);
        expect(dequeued[0]).toMatchObject({ id: t2.id, state: 'STARTED' });
    });
    it('should be dequeued according to group pattern max concurrency', async () => {
        const groupPrefix = nanoid();
        const groupKey = `${groupPrefix}${nanoid()}`;
        const groupMaxConcurrency = 2;
        const t0 = await createTask(db, { groupKey, groupMaxConcurrency });
        const t1 = await createTask(db, { groupKey, groupMaxConcurrency });

        const groupKeyPattern = `${groupPrefix}*`;
        let dequeued = (await tasks.dequeue(db, { groupKeyPattern, limit: 10 })).unwrap();
        expect(dequeued).toHaveLength(2);
        expect(dequeued[0]).toMatchObject({ id: t0.id, state: 'STARTED' });
        expect(dequeued[1]).toMatchObject({ id: t1.id, state: 'STARTED' });

        // group has reached its max concurrency, so no more tasks should be dequeued
        const t2 = await createTask(db, { groupKey, groupMaxConcurrency });
        dequeued = (await tasks.dequeue(db, { groupKeyPattern, limit: 10 })).unwrap();
        expect(dequeued).toHaveLength(0);

        // dequeuing tasks with different group key should not be affected
        const t3 = await createTask(db, { groupKey: nanoid(), groupMaxConcurrency });
        dequeued = (await tasks.dequeue(db, { groupKeyPattern: t3.groupKey, limit: 10 })).unwrap();
        expect(dequeued).toHaveLength(1);
        expect(dequeued[0]).toMatchObject({ id: t3.id, state: 'STARTED' });

        // tasks now completes
        await succeedTask(db, t0.id);
        await succeedTask(db, t1.id);

        // group should be able to dequeue again
        dequeued = (await tasks.dequeue(db, { groupKeyPattern, limit: 10 })).unwrap();
        expect(dequeued).toHaveLength(1);
        expect(dequeued[0]).toMatchObject({ id: t2.id, state: 'STARTED' });
    });
    it('should respect group max concurrency with parallel dequeue calls', async () => {
        const groupKey = nanoid();
        const groupMaxConcurrency = 2;

        // creating and dequeing tasks in parallel in a tight loop
        // to increase the chance of race conditions
        const createdPromises: Promise<Task>[] = [];
        const createInterval = setInterval(() => {
            createdPromises.push(createTask(db, { groupKey, groupMaxConcurrency }));
        }, 1);
        const dequeuePromises: Promise<Task[]>[] = [];
        const dequeueInterval = setInterval(() => {
            dequeuePromises.push(tasks.dequeue(db, { groupKeyPattern: groupKey, limit: 100 }).then((d) => d.unwrap()));
        }, 1);

        await new Promise((resolve) => void setTimeout(resolve, 200));
        clearInterval(createInterval);
        clearInterval(dequeueInterval);

        const created = await Promise.all(createdPromises);
        const dequeued = (await Promise.all(dequeuePromises)).flat();

        expect(created.length).toBeGreaterThan(groupMaxConcurrency);
        expect(dequeued).toHaveLength(groupMaxConcurrency);
    });
    it('should expires tasks if createdToStartedTimeoutSecs is reached', async () => {
        const timeout = 1;
        await createTask(db, { createdToStartedTimeoutSecs: timeout });
        await new Promise((resolve) => void setTimeout(resolve, timeout * 1100));
        const expired = (await tasks.expiresIfTimeout(db)).unwrap();
        expect(expired).toHaveLength(1);
        expect(expired[0]?.output).toMatchObject({ reason: `createdToStartedTimeoutSecs_exceeded` });
    });
    it('should expires tasks if startedToCompletedTimeoutSecs is reached', async () => {
        const timeout = 1;
        await startTask(db, { startedToCompletedTimeoutSecs: timeout });
        await new Promise((resolve) => void setTimeout(resolve, timeout * 1100));
        const expired = (await tasks.expiresIfTimeout(db)).unwrap();
        expect(expired).toHaveLength(1);
        expect(expired[0]?.output).toMatchObject({ reason: `startedToCompletedTimeoutSecs_exceeded` });
    });
    it('should expires tasks if heartbeatTimeoutSecs is reached', async () => {
        const timeout = 1;
        await startTask(db, { heartbeatTimeoutSecs: timeout });
        await new Promise((resolve) => void setTimeout(resolve, timeout * 1100));
        const expired = (await tasks.expiresIfTimeout(db)).unwrap();
        expect(expired).toHaveLength(1);
        expect(expired[0]?.output).toMatchObject({ reason: `heartbeatTimeoutSecs_exceeded` });
    });
    it('should search tasks', async () => {
        const t1 = await createTaskWithState(db, 'STARTED');
        const t2 = await createTaskWithState(db, 'CREATED');
        const t3 = await createTaskWithState(db, 'CREATED');

        const l1 = (await tasks.search(db)).unwrap();
        expect(l1.length).toBe(3);

        const l2 = (await tasks.search(db, { groupKey: t1.groupKey })).unwrap();
        expect(l2.length).toBe(1);
        expect(l2.map((t) => t.id)).toStrictEqual([t1.id]);

        const l3 = (await tasks.search(db, { states: ['CREATED'] })).unwrap();
        expect(l3.length).toBe(2);
        expect(l3.map((t) => t.id)).toStrictEqual([t2.id, t3.id]);

        const l4 = (await tasks.search(db, { states: ['CREATED'], groupKey: 'unkown' })).unwrap();
        expect(l4.length).toBe(0);

        const l5 = (await tasks.search(db, { ids: [t1.id, t2.id] })).unwrap();
        expect(l5.length).toBe(2);
        expect(l5.map((t) => t.id)).toStrictEqual([t1.id, t2.id]);
    });
    describe('getGroupsWithBackpressure', () => {
        it('should return empty when no tasks exist', async () => {
            const result = (await tasks.getGroupsWithBackpressure(db, { limit: 10 })).unwrap();
            expect(result).toEqual([]);
        });
        it('should return empty when no group exceeds its max concurrency', async () => {
            await createTask(db, { groupKey: 'sync:environment:1', groupMaxConcurrency: 5 });
            await createTask(db, { groupKey: 'sync:environment:1', groupMaxConcurrency: 5 });
            const result = (await tasks.getGroupsWithBackpressure(db, { limit: 10 })).unwrap();
            expect(result).toEqual([]);
        });
        it('should return groups exceeding their max concurrency', async () => {
            for (let i = 0; i < 3; i++) {
                await createTask(db, { groupKey: 'sync:environment:1', groupMaxConcurrency: 2 });
            }
            await createTask(db, { groupKey: 'sync:environment:2', groupMaxConcurrency: 5 });
            const result = (await tasks.getGroupsWithBackpressure(db, { limit: 10 })).unwrap();
            expect(result).toEqual([{ group_key: 'sync:environment:1', queued: 3 }]);
        });
        it('should respect the limit', async () => {
            for (let i = 0; i < 3; i++) {
                await createTask(db, { groupKey: 'sync:environment:1', groupMaxConcurrency: 1 });
                await createTask(db, { groupKey: 'sync:environment:2', groupMaxConcurrency: 1 });
                await createTask(db, { groupKey: 'sync:environment:3', groupMaxConcurrency: 1 });
            }
            const result = (await tasks.getGroupsWithBackpressure(db, { limit: 2 })).unwrap();
            expect(result).toHaveLength(2);
        });
        it('should ignore groups with group_max_concurrency = 0', async () => {
            for (let i = 0; i < 5; i++) {
                await createTask(db, { groupKey: 'sync:environment:1', groupMaxConcurrency: 0 });
            }
            const result = (await tasks.getGroupsWithBackpressure(db, { limit: 10 })).unwrap();
            expect(result).toEqual([]);
        });
        it('should reflect a concurrency override stamped at create time', async () => {
            // the override is set before the tasks are created, so it is stamped onto them
            (await groupOverrides.upsert(db, { groupKey: 'sync:environment:1', maxConcurrency: 2 })).unwrap();
            for (let i = 0; i < 3; i++) {
                await createTask(db, { groupKey: 'sync:environment:1', groupMaxConcurrency: 5 });
            }
            expect((await tasks.getGroupsWithBackpressure(db, { limit: 10 })).unwrap()).toEqual([{ group_key: 'sync:environment:1', queued: 3 }]);
        });
    });
    describe('concurrencyPerGroup', () => {
        it('counts started tasks per group, leaving out other states', async () => {
            await startTask(db, { groupKey: 'sync:environment:1' });
            await startTask(db, { groupKey: 'sync:environment:1' });
            await startTask(db, { groupKey: 'action:environment:1' });
            await createTask(db, { groupKey: 'action:environment:1' }); // tasks in the backlog do not count towards concurrency

            // tasks that are started and terminated between snapshots are not counted
            const succeeded = await startTask(db, { groupKey: 'sync:environment:3' });
            await succeedTask(db, succeeded.id);

            const counts = (await tasks.concurrencyPerGroup(db, { queryTimeoutMs: 1000 })).unwrap();
            expect(counts).toEqual(
                new Map([
                    ['sync:environment:1', 2],
                    ['action:environment:1', 1]
                ])
            );
        });
        it('returns an error when the count exceeds the query timeout', async () => {
            // Holding an exclusive lock makes the count wait, which triggers the timeout.
            const blocker = await db.transaction();
            try {
                await blocker.raw(`LOCK TABLE ${tasks.TASKS_TABLE} IN ACCESS EXCLUSIVE MODE`);
                expect((await tasks.concurrencyPerGroup(db, { queryTimeoutMs: 100 })).isErr()).toBe(true);
            } finally {
                await blocker.rollback();
            }
        });
    });
    describe('concurrency overrides', () => {
        it('stamps the override onto the task at create time', async () => {
            const groupKey = nanoid();
            (await groupOverrides.upsert(db, { groupKey, maxConcurrency: 2 })).unwrap();

            const task = await createTask(db, { groupKey, groupMaxConcurrency: 5 });
            expect(task.groupMaxConcurrency).toBe(2);
        });
        it('caps dequeue by an override set before the tasks are created', async () => {
            const groupKey = nanoid();
            (await groupOverrides.upsert(db, { groupKey, maxConcurrency: 2 })).unwrap();
            for (let i = 0; i < 5; i++) {
                await createTask(db, { groupKey, groupMaxConcurrency: 5 });
            }

            const dequeued = (await tasks.dequeue(db, { groupKeyPattern: groupKey, limit: 10 })).unwrap();
            expect(dequeued).toHaveLength(2);
        });
        it('can raise concurrency above the default', async () => {
            const groupKey = nanoid();
            (await groupOverrides.upsert(db, { groupKey, maxConcurrency: 3 })).unwrap();
            for (let i = 0; i < 3; i++) {
                await createTask(db, { groupKey, groupMaxConcurrency: 1 });
            }

            const dequeued = (await tasks.dequeue(db, { groupKeyPattern: groupKey, limit: 10 })).unwrap();
            expect(dequeued).toHaveLength(3);
        });
        it('does not affect tasks created before the override', async () => {
            const groupKey = nanoid();
            const before = await createTask(db, { groupKey, groupMaxConcurrency: 5 });
            expect(before.groupMaxConcurrency).toBe(5);

            // setting the override only stamps tasks created afterwards
            (await groupOverrides.upsert(db, { groupKey, maxConcurrency: 2 })).unwrap();
            const after = await createTask(db, { groupKey, groupMaxConcurrency: 5 });
            expect(after.groupMaxConcurrency).toBe(2);
        });
        it('reverts to the default once the override is removed', async () => {
            const groupKey = nanoid();
            (await groupOverrides.upsert(db, { groupKey, maxConcurrency: 1 })).unwrap();
            const capped = await createTask(db, { groupKey, groupMaxConcurrency: 5 });
            expect(capped.groupMaxConcurrency).toBe(1);

            (await groupOverrides.remove(db, groupKey)).unwrap();
            const uncapped = await createTask(db, { groupKey, groupMaxConcurrency: 5 });
            expect(uncapped.groupMaxConcurrency).toBe(5);
        });
    });
    it('should hard-delete terminated tasks older than N days and keep newer ones', async () => {
        const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
        const oldTask = await createTask(db, { startsAfter: twoDaysAgo });
        (await tasks.transitionState(db, { taskId: oldTask.id, newState: 'STARTED' })).unwrap();
        (await tasks.transitionState(db, { taskId: oldTask.id, newState: 'SUCCEEDED', output: {} })).unwrap();
        const newTask = await createTaskWithState(db, 'SUCCEEDED');

        (await tasks.hardDeleteOlderThanNDays(db, 1)).unwrap();

        const remaining = (await tasks.search(db)).unwrap().map((t) => t.id);
        expect(remaining).toContain(newTask.id);
        expect(remaining).not.toContain(oldTask.id);
    });
    it('should be successfully saving json output', async () => {
        const outputs = [1, 'one', true, null, ['a', 'b'], { a: 1, b: 2, s: 'two', arr: ['a', 'b'] }, [{ id: 'a' }, { id: 'b' }]];
        for (const output of outputs) {
            const task = await createTaskWithState(db, 'STARTED');
            (await tasks.transitionState(db, { taskId: task.id, newState: 'SUCCEEDED', output })).unwrap();
        }
    });
});

async function createTaskWithState(db: knex.Knex, state: TaskState): Promise<Task> {
    switch (state) {
        case 'CREATED':
            return createTask(db);
        case 'STARTED':
            return startTask(db);
        case 'FAILED':
            return startTask(db).then(async (t) => (await tasks.transitionState(db, { taskId: t.id, newState: 'FAILED', output: { foo: 'bar' } })).unwrap());
        case 'SUCCEEDED':
            return startTask(db).then(async (t) => (await tasks.transitionState(db, { taskId: t.id, newState: 'SUCCEEDED', output: { foo: 'bar' } })).unwrap());
        case 'EXPIRED':
            return startTask(db).then(async (t) =>
                (await tasks.transitionState(db, { taskId: t.id, newState: 'EXPIRED', output: { reason: `timeout_exceeded` } })).unwrap()
            );
        case 'CANCELLED':
            return startTask(db).then(async (t) =>
                (await tasks.transitionState(db, { taskId: t.id, newState: 'CANCELLED', output: { reason: 'cancelled_via_ui' } })).unwrap()
            );
    }
}

async function createTask(db: knex.Knex, props?: Partial<tasks.TaskProps>): Promise<Task> {
    const now = new Date();
    const res = await tasks.create(db, [
        {
            name: props?.name || nanoid(),
            payload: props?.payload || {},
            groupKey: props?.groupKey || nanoid(),
            groupMaxConcurrency: props?.groupMaxConcurrency || 0,
            retryMax: props?.retryMax || 3,
            retryCount: props?.retryCount || 1,
            startsAfter: props?.startsAfter || now,
            createdToStartedTimeoutSecs: props?.createdToStartedTimeoutSecs || 10,
            startedToCompletedTimeoutSecs: props?.startedToCompletedTimeoutSecs || 20,
            heartbeatTimeoutSecs: props?.heartbeatTimeoutSecs || 5,
            scheduleId: props?.scheduleId || null,
            retryKey: props?.retryKey || null,
            ownerKey: props?.ownerKey || null
        }
    ]);
    if (res.isErr()) {
        throw new Error(`Failed to create task: ${res.error.message}`);
    }
    const task = res.value.created[0];
    if (!task) {
        throw new Error('No task created');
    }
    return task;
}

async function startTask(db: knex.Knex, props?: Partial<tasks.TaskProps>): Promise<Task> {
    return createTask(db, props).then(async (t) => (await tasks.transitionState(db, { taskId: t.id, newState: 'STARTED' })).unwrap());
}

async function succeedTask(db: knex.Knex, taskId: string): Promise<Task> {
    return tasks.transitionState(db, { taskId, newState: 'SUCCEEDED', output: true }).then((t) => t.unwrap());
}
