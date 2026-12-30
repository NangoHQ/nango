import getPort from 'get-port';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { InMemorySlidingWindowRateLimiter } from '@nangohq/kvstore';
import { getTestDbClient, Scheduler } from '@nangohq/scheduler';
import { nanoid } from '@nangohq/utils';

import { TaskEventsHandler } from '../events.js';
import { getServer } from '../server.js';
import { OrchestratorClient } from './client.js';

import type { PostImmediate } from '../routes/v1/postImmediate.js';
import type { Task } from '@nangohq/scheduler';
import type { Result } from '@nangohq/utils';

const dbClient = getTestDbClient('orchestrator_client');
const eventsHandler = new TaskEventsHandler(dbClient.db);
const scheduler = new Scheduler({
    db: dbClient.db,
    on: eventsHandler.onCallbacks,
    onError: () => {}
});
const immediateRateLimiter = new InMemorySlidingWindowRateLimiter({ keyPrefix: 'orchestrator-client-test', limit: 1_000_000, windowMs: 60_000 });

describe('OrchestratorClient', async () => {
    const server = getServer(scheduler, eventsHandler, immediateRateLimiter);
    const port = await getPort();
    const client = new OrchestratorClient({ baseUrl: `http://localhost:${port}` });

    beforeAll(async () => {
        await dbClient.migrate();
        server.listen(port);
    });

    afterAll(async () => {
        scheduler.stop();
        await immediateRateLimiter.destroy();
        await dbClient.clearDatabase();
        await dbClient.destroy();
    });

    describe('recurring schedule', () => {
        it('should be created', async () => {
            const res = await client.recurring({
                name: nanoid(),
                state: 'STARTED',
                startsAt: new Date(),
                frequencyMs: 300_000,
                group: { key: nanoid(), maxConcurrency: 0 },
                retry: { max: 0 },
                timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
                args: {
                    type: 'sync',
                    syncId: 'sync-a',
                    syncName: nanoid(),
                    connection: {
                        id: 123,
                        connection_id: 'C',
                        provider_config_key: 'P',
                        environment_id: 456
                    },
                    debug: false
                }
            });
            expect(res.isOk()).toBe(true);
        });
        it('should be updatable', async () => {
            const name = nanoid();
            await client.recurring({
                name,
                state: 'STARTED',
                startsAt: new Date(),
                frequencyMs: 300_000,
                group: { key: nanoid(), maxConcurrency: 0 },
                retry: { max: 0 },
                timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
                args: {
                    type: 'sync',
                    syncId: 'sync-a',
                    syncName: nanoid(),
                    connection: {
                        id: 123,
                        connection_id: 'C',
                        provider_config_key: 'P',
                        environment_id: 456
                    },
                    debug: false
                }
            });

            const res = await client.updateSyncFrequency({ scheduleName: name, frequencyMs: 600_000 });
            expect(res.isOk()).toBe(true);
        });
        it('should be paused/unpaused/deleted', async () => {
            const scheduleName = nanoid();
            await client.recurring({
                name: scheduleName,
                state: 'STARTED',
                startsAt: new Date(),
                frequencyMs: 300_000,
                group: { key: nanoid(), maxConcurrency: 0 },
                retry: { max: 0 },
                timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
                args: {
                    type: 'sync',
                    syncId: 'sync-a',
                    syncName: nanoid(),
                    connection: {
                        id: 123,
                        connection_id: 'C',
                        provider_config_key: 'P',
                        environment_id: 456
                    },
                    debug: false
                }
            });
            const paused = await client.pauseSync({ scheduleName });
            expect(paused.isOk(), `pausing failed ${JSON.stringify(paused)}`).toBe(true);
            const unpaused = await client.unpauseSync({ scheduleName });
            expect(unpaused.isOk(), `pausing failed ${JSON.stringify(unpaused)}`).toBe(true);
            const deleted = await client.deleteSync({ scheduleName });
            expect(deleted.isOk(), `pausing failed ${JSON.stringify(deleted)}`).toBe(true);
        });
        it('should stay paused when unpauseSync is called with preserveIfPaused', async () => {
            const scheduleName = nanoid();
            await client.recurring({
                name: scheduleName,
                state: 'STARTED',
                startsAt: new Date(),
                frequencyMs: 300_000,
                group: { key: nanoid(), maxConcurrency: 0 },
                retry: { max: 0 },
                timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
                args: {
                    type: 'sync',
                    syncId: 'sync-a',
                    syncName: nanoid(),
                    connection: {
                        id: 123,
                        connection_id: 'C',
                        provider_config_key: 'P',
                        environment_id: 456
                    },
                    debug: false
                }
            });
            await client.pauseSync({ scheduleName });

            const unpaused = await client.unpauseSync({ scheduleName, preserveIfPaused: true });
            expect(unpaused.isOk(), `unpausing failed ${JSON.stringify(unpaused)}`).toBe(true);

            const [schedule] = (await client.searchSchedules({ scheduleNames: [scheduleName], limit: 1 })).unwrap();
            expect(schedule?.state).toBe('PAUSED');
        });
        it('should be searchable', async () => {
            const name = nanoid();
            await client.recurring({
                name,
                state: 'STARTED',
                startsAt: new Date(),
                frequencyMs: 300_000,
                group: { key: nanoid(), maxConcurrency: 0 },
                retry: { max: 0 },
                timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
                args: {
                    type: 'sync',
                    syncId: 'sync-a',
                    syncName: nanoid(),
                    connection: {
                        id: 123,
                        connection_id: 'C',
                        provider_config_key: 'P',
                        environment_id: 456
                    },
                    debug: false
                }
            });
            const res = (await client.searchSchedules({ scheduleNames: [name], limit: 1 })).unwrap();
            expect(res.length).toBe(1);
            expect(res[0]?.name).toBe(name);
        });
    });

    describe('heartbeat', () => {
        it('should be successful', async () => {
            const scheduledTask = await immediateAction(client, { groupKey: nanoid() });
            const taskId = scheduledTask.unwrap().taskId;
            const beforeTask = await scheduler.get({ taskId });
            const res = await client.heartbeat({ taskId });
            const after = await scheduler.get({ taskId });

            expect(res.isOk(), `heartbeat failed: ${res.isErr() ? JSON.stringify(res.error) : ''}`).toBe(true);
            expect(after.unwrap().lastHeartbeatAt.getTime()).toBeGreaterThan(beforeTask.unwrap().lastHeartbeatAt.getTime());
        });
    });

    describe('immediate', () => {
        it('should return a structured duplicate-name error when task name already exists', async () => {
            const name = nanoid();
            const groupKey = nanoid();
            const request = {
                name,
                group: { key: groupKey, maxConcurrency: 0 },
                retry: { count: 0, max: 0 },
                timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
                args: {
                    type: 'action' as const,
                    actionName: nanoid(),
                    connection: {
                        id: 123,
                        connection_id: 'C',
                        provider_config_key: 'P',
                        environment_id: 456
                    },
                    activityLogId: '789',
                    input: { foo: 'bar' }
                }
            };

            const first = await client.immediate(request);
            expect(first.isOk()).toBe(true);

            const duplicate = await client.immediate(request);
            expect(duplicate.isErr()).toBe(true);
            if (duplicate.isErr()) {
                expect(duplicate.error.name).toBe('duplicate_task_name');
                expect(duplicate.error.payload).toEqual({});
            }
        });

        it('should return the task that holds the debounce key instead of creating a new one', async () => {
            const groupKey = nanoid();
            const debounce = { key: nanoid(), ttlMs: 60_000 };
            const request = () => ({
                name: nanoid(),
                group: { key: groupKey, maxConcurrency: 0 },
                retry: { count: 0, max: 0 },
                timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
                debounce,
                args: {
                    type: 'action' as const,
                    actionName: nanoid(),
                    connection: { id: 123, connection_id: 'C', provider_config_key: 'P', environment_id: 456 },
                    activityLogId: '789',
                    input: { foo: 'bar' }
                }
            });

            const first = (await client.immediate(request())).unwrap();
            const second = (await client.immediate(request())).unwrap();

            expect(first.debounced).toBe(false);
            expect(second).toStrictEqual({ taskId: first.taskId, retryKey: first.retryKey, debounced: true });
            const tasks = (await scheduler.searchTasks({ groupKey })).unwrap();
            expect(tasks.map((task) => task.id)).toStrictEqual([first.taskId]);
        });
    });

    describe('executeAction', () => {
        it('should be successful when action task succeed', async () => {
            const groupKey = nanoid();
            const output = { count: 9 };

            const processor = new MockProcessor({
                groupKey,
                process: async (task) => {
                    await scheduler.succeed({ taskId: task.id, output });
                }
            });
            try {
                const res = await client.executeAction({
                    name: nanoid(),
                    group: { key: groupKey, maxConcurrency: 0 },
                    args: {
                        actionName: 'Action',
                        connection: {
                            id: 1234,
                            connection_id: 'C',
                            provider_config_key: 'P',
                            environment_id: 5678
                        },
                        activityLogId: '9876',
                        input: { foo: 'bar' },
                        async: false
                    }
                });
                expect(res.unwrap()).toStrictEqual({ output, debounced: false, completedAt: expect.any(String) });
            } finally {
                processor.stop();
            }
        });
        it.each([
            { outcome: 'output', succeeds: true },
            { outcome: 'error', succeeds: false }
        ])('should return the $outcome of the first call when the debounce key was already used', async ({ succeeds }) => {
            const groupKey = nanoid();
            const debounce = { key: nanoid(), ttlMs: 60_000 };
            const result = { count: 9 };
            const processed = new Set<string>();
            const processor = new MockProcessor({
                groupKey,
                process: async (task) => {
                    processed.add(task.id);
                    await (succeeds ? scheduler.succeed({ taskId: task.id, output: result }) : scheduler.fail({ taskId: task.id, error: result }));
                }
            });
            const execute = () =>
                client.executeAction({
                    name: nanoid(),
                    group: { key: groupKey, maxConcurrency: 0 },
                    debounce,
                    args: {
                        actionName: 'Action',
                        connection: { id: 1234, connection_id: 'C', provider_config_key: 'P', environment_id: 5678 },
                        activityLogId: '9876',
                        input: { foo: 'bar' },
                        async: false
                    }
                });
            try {
                const first = await execute();
                const second = await execute();

                if (succeeds) {
                    const { completedAt } = first.unwrap();
                    expect(first.unwrap()).toStrictEqual({ output: result, debounced: false, completedAt: expect.any(String) });
                    expect(second.unwrap()).toStrictEqual({ output: result, debounced: true, completedAt });
                } else {
                    const completedAt = first.isErr() && first.error.completedAt;
                    expect(first.isErr() && first.error).toMatchObject({ name: 'task_failed_error', payload: result, debounced: false });
                    expect(completedAt).toEqual(expect.any(String));
                    expect(second.isErr() && second.error).toMatchObject({ name: 'task_failed_error', payload: result, debounced: true, completedAt });
                }
                expect(processed.size).toBe(1);
            } finally {
                processor.stop();
            }
        });
        it('should return an error if action task fails', async () => {
            const groupKey = nanoid();

            const errorPayload = { message: 'something bad happened' };
            const processor = new MockProcessor({
                groupKey,
                process: async (task) => {
                    await scheduler.fail({ taskId: task.id, error: errorPayload });
                }
            });
            try {
                const res = await client.executeAction({
                    name: nanoid(),
                    group: { key: groupKey, maxConcurrency: 0 },
                    args: {
                        actionName: 'Action',
                        connection: {
                            id: 1234,
                            connection_id: 'C',
                            provider_config_key: 'P',
                            environment_id: 5678
                        },
                        activityLogId: '9876',
                        input: { foo: 'bar' },
                        async: false
                    }
                });
                expect(res.isOk()).toBe(false);
                if (res.isErr()) {
                    expect(res.error.payload).toBe(res.error.payload);
                }
            } finally {
                processor.stop();
            }
        });
    });
    describe('executeWebhook', () => {
        it('should be successful', async () => {
            const groupKey = nanoid();

            const processor = new MockProcessor({
                groupKey,
                process: async (task) => {
                    await scheduler.succeed({ taskId: task.id, output: null });
                }
            });
            try {
                const res = await client.executeWebhook({
                    name: nanoid(),
                    group: { key: groupKey, maxConcurrency: 0 },
                    args: {
                        webhookName: 'W',
                        parentSyncName: 'parent',
                        connection: {
                            id: 1234,
                            connection_id: 'C',
                            provider_config_key: 'P',
                            environment_id: 5678
                        },
                        activityLogId: '9876',
                        input: { foo: 'bar' }
                    }
                });
                expect(res.isOk()).toBe(true);
            } finally {
                processor.stop();
            }
        });
    });
    describe('executeWebhookBatch', () => {
        it('should schedule a batch of webhooks in a single call', async () => {
            const groupKey = nanoid();
            const batchSize = 5;
            const propsList = Array.from({ length: batchSize }, () => ({
                name: nanoid(),
                group: { key: groupKey, maxConcurrency: 0 },
                args: {
                    webhookName: 'W',
                    parentSyncName: 'parent',
                    connection: {
                        id: 1,
                        connection_id: 'C',
                        provider_config_key: 'P',
                        environment_id: 1
                    },
                    activityLogId: 'a',
                    input: { foo: 'bar' }
                }
            }));

            const res = await client.executeWebhookBatch(propsList);
            expect(res.isOk()).toBe(true);
            if (res.isOk()) {
                expect(res.value).toHaveLength(batchSize);
                for (let i = 0; i < batchSize; i++) {
                    const entry = res.value[i]!;
                    expect(entry.isOk()).toBe(true);
                    if (entry.isOk()) {
                        expect(entry.value.taskId).toMatch(/.+/);
                        expect(entry.value.retryKey).toMatch(/.+/);
                    }
                }
            }
        });
        it('should report duplicate-name failures per-entry without failing the whole batch', async () => {
            const groupKey = nanoid();
            const existingName = nanoid();

            const firstRes = await client.executeWebhookBatch([
                {
                    name: existingName,
                    group: { key: groupKey, maxConcurrency: 0 },
                    args: {
                        webhookName: 'W',
                        parentSyncName: 'parent',
                        connection: { id: 1, connection_id: 'C', provider_config_key: 'P', environment_id: 1 },
                        activityLogId: 'a',
                        input: {}
                    }
                }
            ]);
            expect(firstRes.isOk()).toBe(true);

            const newName = nanoid();
            const secondRes = await client.executeWebhookBatch([
                {
                    name: existingName,
                    group: { key: groupKey, maxConcurrency: 0 },
                    args: {
                        webhookName: 'W',
                        parentSyncName: 'parent',
                        connection: { id: 1, connection_id: 'C', provider_config_key: 'P', environment_id: 1 },
                        activityLogId: 'a',
                        input: {}
                    }
                },
                {
                    name: newName,
                    group: { key: groupKey, maxConcurrency: 0 },
                    args: {
                        webhookName: 'W',
                        parentSyncName: 'parent',
                        connection: { id: 1, connection_id: 'C', provider_config_key: 'P', environment_id: 1 },
                        activityLogId: 'a',
                        input: {}
                    }
                }
            ]);
            expect(secondRes.isOk()).toBe(true);
            if (secondRes.isOk()) {
                expect(secondRes.value[0]?.isErr()).toBe(true);
                if (secondRes.value[0]?.isErr()) {
                    expect(secondRes.value[0].error.name).toBe('duplicate_task_name');
                }
                expect(secondRes.value[1]?.isOk()).toBe(true);
            }
        });
        it('should reject batches containing duplicate task names', async () => {
            const sharedName = nanoid();
            const groupKey = nanoid();
            const props = {
                name: sharedName,
                group: { key: groupKey, maxConcurrency: 0 },
                args: {
                    webhookName: 'W',
                    parentSyncName: 'parent',
                    connection: { id: 1, connection_id: 'C', provider_config_key: 'P', environment_id: 1 },
                    activityLogId: 'a',
                    input: {}
                }
            };
            const res = await client.executeWebhookBatch([props, props]);
            expect(res.isErr()).toBe(true);
            if (res.isErr()) {
                expect(res.error.name).toBe('fetch_failed');
                expect(JSON.stringify(res.error.payload)).toContain('duplicate task names within batch');
            }
        });
    });
    describe('executeFunctionBatch', () => {
        it('should schedule a batch of asynchronous functions in a single call', async () => {
            const groupKey = nanoid();
            const batchSize = 5;
            const propsList = Array.from({ length: batchSize }, () => ({
                name: nanoid(),
                group: { key: groupKey, maxConcurrency: 0 },
                retry: { count: 0, max: 0 },
                ownerKey: 'environment:1',
                args: {
                    functionUuid: '11111111-1111-4111-8111-111111111111',
                    connection: { id: 1, connection_id: 'C', provider_config_key: 'P', environment_id: 1 },
                    activityLogId: 'a',
                    trigger: {
                        kind: 'http' as const,
                        input: { issue: 123 },
                        request: {
                            method: 'POST' as const,
                            path: '/webhook',
                            headers: {},
                            query: {},
                            body: { issue: 123 }
                        },
                        subscriptions: ['issues'],
                        connection: { connectionId: 'C', integrationId: 'P' }
                    },
                    async: true as const
                }
            }));

            const res = await client.executeFunctionBatch(propsList);
            expect(res.isOk()).toBe(true);
            if (res.isOk()) {
                expect(res.value).toHaveLength(batchSize);
                for (const entry of res.value) {
                    expect(entry.isOk()).toBe(true);
                }
            }

            const tasks = (await client.dequeue({ groupKeyPattern: groupKey, limit: batchSize, longPolling: false })).unwrap();
            expect(tasks).toHaveLength(batchSize);
            for (const task of tasks) {
                expect(task.isFunction()).toBe(true);
                if (task.isFunction()) {
                    expect(task.trigger).toMatchObject({ kind: 'http', subscriptions: ['issues'] });
                }
            }
        });
    });
    describe('succeed', () => {
        it('should support big output', async () => {
            const groupKey = nanoid();
            const actionA = await immediateAction(client, { groupKey });
            await client.dequeue({ groupKeyPattern: groupKey, limit: 1, longPolling: false });
            const res = await client.succeed({ taskId: actionA.unwrap().taskId, output: { a: 'a'.repeat(10_000_000) } });
            expect(res.isOk()).toBe(true);
        });
    });
    describe('search', () => {
        it('should returns task by ids', async () => {
            const groupKey = nanoid();
            const actionA = await immediateAction(client, { groupKey });
            const actionB = await immediateAction(client, { groupKey });
            const ids = [actionA.unwrap().taskId, actionB.unwrap().taskId];
            const res = await client.searchTasks({ ids });
            expect(res.unwrap().length).toBe(2);
            expect(res.unwrap().map((task) => task.id)).toEqual(ids);
        });
    });
    describe('dequeue', () => {
        it('should returns nothing if no scheduled task', async () => {
            const res = await client.dequeue({ groupKeyPattern: 'abc', limit: 1, longPolling: false });
            expect(res.unwrap()).toEqual([]);
        });
        it('should return scheduled tasks', async () => {
            const groupKey = nanoid();
            const scheduledAction = await immediateAction(client, { groupKey });
            const scheduledWebhook = await client.immediate({
                name: nanoid(),
                group: { key: groupKey, maxConcurrency: 0 },
                retry: { count: 0, max: 0 },
                timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
                args: {
                    type: 'webhook',
                    webhookName: `webhook-a`,
                    parentSyncName: 'parent',
                    connection: {
                        id: 123,
                        connection_id: 'C',
                        provider_config_key: 'P',
                        environment_id: 456
                    },
                    activityLogId: '789',
                    input: { foo: 'bar' }
                }
            });
            const res = await client.dequeue({ groupKeyPattern: groupKey, limit: 2, longPolling: false });
            expect(res.unwrap().length).toBe(2);
            expect(res.unwrap()[0]?.isAction()).toBe(true);
            expect(res.unwrap()[1]?.isWebhook()).toBe(true);
            expect(res.unwrap().map((task) => task.id)).toEqual([scheduledAction.unwrap().taskId, scheduledWebhook.unwrap().taskId]);
        });
    });
    describe('getRetryOutput', () => {
        it('should return not_found if retryKey does not exist', async () => {
            const res = (
                await client.getOutput({
                    retryKey: '00000000-0000-0000-0000-000000000000',
                    ownerKey: 'does-not-exist'
                })
            ).unwrap();
            expect(res).toEqual({ state: 'not_found' });
        });
        it('should return not_found if owner key does not match', async () => {
            const groupKey = nanoid();
            const ownerKey = nanoid();
            const expectedOutput = { count: 9 };
            let processed = false;

            const processor = new MockProcessor({
                groupKey,
                process: async (task) => {
                    await scheduler.succeed({ taskId: task.id, output: expectedOutput });
                    processed = true;
                }
            });
            try {
                const task = await immediateAction(client, { groupKey, ownerKey });
                const retryKey = task.unwrap().retryKey;
                expect(retryKey).not.toBeNull();

                while (!processed) {
                    await new Promise((resolve) => setTimeout(resolve, 10));
                }

                const output = (await client.getOutput({ retryKey, ownerKey: 'another-owner' })).unwrap();
                expect(output).toEqual({ state: 'not_found' });
            } finally {
                processor.stop();
            }
        });
        it('should return in_progress if the task has not terminated', async () => {
            const groupKey = nanoid();
            const ownerKey = nanoid();

            const task = await immediateAction(client, { groupKey, ownerKey });
            const retryKey = task.unwrap().retryKey;
            expect(retryKey).not.toBeNull();

            const output = (await client.getOutput({ retryKey, ownerKey })).unwrap();
            expect(output).toEqual({ state: 'in_progress' });
        });
        it('should return the output of successful task (no retry)', async () => {
            const groupKey = nanoid();
            const ownerKey = nanoid();
            const expectedOutput = { count: 9 };
            let processed = false;

            const processor = new MockProcessor({
                groupKey,
                process: async (task) => {
                    await scheduler.succeed({ taskId: task.id, output: expectedOutput });
                    processed = true;
                }
            });
            try {
                const task = await immediateAction(client, { groupKey, ownerKey });
                const retryKey = task.unwrap().retryKey;
                expect(retryKey).not.toBeNull();

                while (!processed) {
                    await new Promise((resolve) => setTimeout(resolve, 10));
                }

                const output = (await client.getOutput({ retryKey, ownerKey })).unwrap();
                expect(output).toEqual({ state: 'done', output: expectedOutput });
            } finally {
                processor.stop();
            }
        });
        it('should return a null output as a completed task', async () => {
            const groupKey = nanoid();
            const ownerKey = nanoid();
            let processed = false;

            const processor = new MockProcessor({
                groupKey,
                process: async (task) => {
                    await scheduler.succeed({ taskId: task.id, output: null });
                    processed = true;
                }
            });
            try {
                const task = await immediateAction(client, { groupKey, ownerKey });
                const retryKey = task.unwrap().retryKey;
                expect(retryKey).not.toBeNull();

                while (!processed) {
                    await new Promise((resolve) => setTimeout(resolve, 10));
                }

                const output = (await client.getOutput({ retryKey, ownerKey })).unwrap();
                expect(output).toEqual({ state: 'done', output: null });
            } finally {
                processor.stop();
            }
        });
        it('should return the output of successful retry', async () => {
            const groupKey = nanoid();
            const ownerKey = nanoid();
            const expectedOutput = { count: 9 };
            let processed = false;
            const retryMax = 3;

            const processor = new MockProcessor({
                groupKey,
                process: async (task) => {
                    if (task.retryCount === retryMax) {
                        await scheduler.succeed({ taskId: task.id, output: expectedOutput });
                        processed = true;
                    } else {
                        await scheduler.fail({ taskId: task.id, error: { message: 'it failed' } });
                    }
                }
            });
            try {
                const task = await immediateAction(client, { groupKey, ownerKey, retryMax });
                const retryKey = task.unwrap().retryKey;
                expect(retryKey).not.toBeNull();

                while (!processed) {
                    await new Promise((resolve) => setTimeout(resolve, 10));
                }

                const output = (await client.getOutput({ retryKey, ownerKey })).unwrap();
                expect(output).toEqual({ state: 'done', output: expectedOutput });
            } finally {
                processor.stop();
            }
        });
        it('should return error when task fails', async () => {
            const groupKey = nanoid();
            const ownerKey = nanoid();
            const expectedError = { message: 'it failed' };
            let processed = false;

            const processor = new MockProcessor({
                groupKey,
                process: async (task) => {
                    await scheduler.fail({ taskId: task.id, error: expectedError });
                    processed = true;
                }
            });
            try {
                const task = await immediateAction(client, { groupKey, ownerKey });
                const retryKey = task.unwrap().retryKey;
                expect(retryKey).not.toBeNull();

                while (!processed) {
                    await new Promise((resolve) => setTimeout(resolve, 10));
                }

                const res = await client.getOutput({ retryKey, ownerKey });
                expect(res.isErr()).toBe(true);
                if (res.isErr()) {
                    expect(res.error.payload).toEqual(expectedError);
                }
            } finally {
                processor.stop();
            }
        });
        it('should return error when all attempts failed', async () => {
            const groupKey = nanoid();
            const ownerKey = nanoid();
            const expectedError = { message: 'it failed' };
            const retryMax = 3;
            let processed = false;

            const processor = new MockProcessor({
                groupKey,
                process: async (task) => {
                    await scheduler.fail({ taskId: task.id, error: expectedError });
                    if (task.retryCount === retryMax) {
                        processed = true;
                    }
                }
            });
            try {
                const task = await immediateAction(client, { groupKey, ownerKey, retryMax });
                const retryKey = task.unwrap().retryKey;
                expect(retryKey).not.toBeNull();

                while (!processed) {
                    await new Promise((resolve) => setTimeout(resolve, 10));
                }

                const res = await client.getOutput({ retryKey, ownerKey });
                expect(res.isErr()).toBe(true);
                if (res.isErr()) {
                    expect(res.error.payload).toEqual(expectedError);
                }
            } finally {
                processor.stop();
            }
        });
        it('should return error when a task with retries left is cancelled', async () => {
            const groupKey = nanoid();
            const ownerKey = nanoid();

            const task = await immediateAction(client, { groupKey, ownerKey, retryMax: 1 });
            const { taskId, retryKey } = task.unwrap();
            (await scheduler.cancel({ taskId, reason: 'cancelled' })).unwrap();

            const res = await client.getOutput({ retryKey, ownerKey });
            expect(res.isErr()).toBe(true);
            if (res.isErr()) {
                expect(res.error.payload).toEqual({ reason: 'cancelled' });
            }
        });
    });
});

async function immediateAction(
    client: OrchestratorClient,
    props: { groupKey: string; retryMax?: number; ownerKey?: string | undefined }
): Promise<Result<PostImmediate['Success']>> {
    return client.immediate({
        name: nanoid(),
        group: { key: props.groupKey, maxConcurrency: 0 },
        retry: { count: 0, max: props.retryMax || 0 },
        ...(props.ownerKey ? { ownerKey: props.ownerKey } : {}),
        timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
        args: {
            type: 'action',
            actionName: nanoid(),
            connection: {
                id: 123,
                connection_id: 'C',
                provider_config_key: 'P',
                environment_id: 456
            },
            activityLogId: '789',
            input: { foo: 'bar' }
        }
    });
}

class MockProcessor {
    private interval;

    constructor({ groupKey, process }: { groupKey: string; process: (task: Task) => void }) {
        this.interval = setInterval(async () => {
            const tasks = (await scheduler.searchTasks({ groupKey })).unwrap();
            for (const task of tasks) {
                switch (task.state) {
                    case 'CREATED':
                        scheduler.dequeue({ groupKeyPattern: groupKey, limit: 1 });
                        break;
                    case 'STARTED':
                        process(task);
                        break;
                }
            }
        }, 100);
    }

    stop() {
        clearTimeout(this.interval);
    }
}
