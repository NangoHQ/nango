import { EventEmitter } from 'node:events';

import getPort from 'get-port';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { InMemorySlidingWindowRateLimiter } from '@nangohq/kvstore';
import { TaskCapExceededError } from '@nangohq/scheduler';
import { Err, metrics, Ok } from '@nangohq/utils';

import { getServer } from '../../server.js';

import type { Scheduler } from '@nangohq/scheduler';
import type { Result } from '@nangohq/utils';
import type { Server } from 'node:http';
import type { MockInstance } from 'vitest';

const immediate = vi.fn(
    (props: { name: string }): Promise<Result<{ task: { id: string; retryKey: string }; debounced: boolean }>> =>
        Promise.resolve(Ok({ task: { id: `task-${props.name}`, retryKey: `retry-${props.name}` }, debounced: false }))
);
const immediateBatch = vi.fn((propsList: { name: string }[]) =>
    Promise.resolve(
        Ok({
            created: propsList.map((props) => ({ ...props, id: `task-${props.name}`, retryKey: `retry-${props.name}` })),
            discarded: []
        })
    )
);
const scheduler = { immediate, immediateBatch } as unknown as Scheduler;
const rateLimiter = new InMemorySlidingWindowRateLimiter({ keyPrefix: 'immediate-route-test', limit: 2, windowMs: 60_000 });
const port = await getPort();
const baseUrl = `http://localhost:${port}`;
let api: Server;

describe('immediate routes', () => {
    let metricsSpy: MockInstance | undefined;

    beforeAll(() => {
        api = getServer(scheduler, new EventEmitter(), rateLimiter).listen(port);
    });

    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        metricsSpy?.mockRestore();
        metricsSpy = undefined;
    });

    afterAll(async () => {
        await new Promise<void>((resolve, reject) => api.close((err) => (err ? reject(err) : resolve())));
        await rateLimiter.destroy();
    });

    it('limits single requests by the caller-provided key', async () => {
        const responses = await Promise.all([
            post('/v1/immediate', buildTask('single-1', 'single-key')),
            post('/v1/immediate', buildTask('single-2', 'single-key'))
        ]);
        const limited = await post('/v1/immediate', buildTask('single-3', 'single-key'));

        expect(responses.map((response) => response.status)).toEqual([200, 200]);
        expect(limited.status).toBe(429);
        expect(limited.headers.get('retry-after')).toBeTruthy();
        await expect(limited.json()).resolves.toMatchObject({
            error: { code: 'rate_limit_exceeded', payload: { retryAfterMs: expect.any(Number) } }
        });
        expect(immediate).toHaveBeenCalledTimes(2);
    });

    it('counts a rate limited task as rejected, not dropped', async () => {
        const spy = (metricsSpy = vi.spyOn(metrics, 'increment').mockImplementation(() => {}));

        await post('/v1/immediate', buildTask('metric-1', 'metric-key'));
        await post('/v1/immediate', buildTask('metric-2', 'metric-key'));
        const limited = await post('/v1/immediate', buildTask('metric-3', 'metric-key'));

        expect(limited.status).toBe(429);
        expect(spy).toHaveBeenCalledWith(metrics.Types.ORCH_TASKS_REJECTED, 1, { reason: 'rate_limit' });
        expect(spy).not.toHaveBeenCalledWith(metrics.Types.ORCH_TASKS_DROPPED, expect.anything(), expect.anything());
    });

    it('returns 429 when the scheduler rejects a capped task', async () => {
        const error = new TaskCapExceededError({ groupKey: 'group', cap: 10 });
        immediate.mockResolvedValueOnce(Err(error));

        const response = await post('/v1/immediate', buildTask('capped'));

        expect(response.status).toBe(429);
        await expect(response.json()).resolves.toEqual({ error: { code: 'task_cap_exceeded', message: error.message } });
        expect(immediate).toHaveBeenCalledOnce();
    });

    it('rejects an empty rate limit key', async () => {
        const response = await post('/v1/immediate', buildTask('empty-key', ''));

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({
            error: {
                code: 'invalid_request',
                errors: [expect.objectContaining({ path: ['rateLimitKey'] })]
            }
        });
        expect(immediate).not.toHaveBeenCalled();
    });

    it('partially admits batches independently per key and preserves result order', async () => {
        const response = await post('/v1/immediate/batch', {
            tasks: [buildTask('a-1', 'batch-a'), buildTask('unlimited'), buildTask('b-1', 'batch-b'), buildTask('a-2', 'batch-a'), buildTask('a-3', 'batch-a')]
        });

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            results: [
                { taskId: 'task-a-1', retryKey: 'retry-a-1' },
                { taskId: 'task-unlimited', retryKey: 'retry-unlimited' },
                { taskId: 'task-b-1', retryKey: 'retry-b-1' },
                { taskId: 'task-a-2', retryKey: 'retry-a-2' },
                {
                    error: {
                        code: 'rate_limit_exceeded',
                        message: 'Rate limit exceeded',
                        payload: { retryAfterMs: expect.any(Number) }
                    }
                }
            ]
        });
        expect(immediateBatch).toHaveBeenCalledOnce();
        expect(immediateBatch.mock.calls[0]![0].map((task) => task.name)).toEqual(['a-1', 'unlimited', 'b-1', 'a-2']);
    });

    it('does not apply the limiter to the existing immediate route', async () => {
        const responses = await Promise.all([
            post('/v1/immediate', buildTask('unlimited-1')),
            post('/v1/immediate', buildTask('unlimited-2')),
            post('/v1/immediate', buildTask('unlimited-3'))
        ]);

        expect(responses.map((response) => response.status)).toEqual([200, 200, 200]);
        expect(immediate).toHaveBeenCalledTimes(3);
    });

    it('creates a task without debounce when none is sent', async () => {
        const spy = (metricsSpy = vi.spyOn(metrics, 'increment').mockImplementation(() => {}));

        const response = await post('/v1/immediate', buildTask('no-debounce'));

        expect(response.status).toBe(200);
        expect(spy).not.toHaveBeenCalled();
        await expect(response.json()).resolves.toStrictEqual({ taskId: 'task-no-debounce', retryKey: 'retry-no-debounce', debounced: false });
        expect(immediate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'no-debounce' }), { debounce: undefined });
    });

    it('passes the debounce key to the scheduler and returns the task that holds it', async () => {
        immediate.mockResolvedValueOnce(Ok({ task: { id: 'task-first', retryKey: 'retry-first' }, debounced: true }));
        const debounce = { key: 'debounce-key', ttlMs: 24 * 60 * 60 * 1000 };
        const spy = (metricsSpy = vi.spyOn(metrics, 'increment').mockImplementation(() => {}));

        const response = await post('/v1/immediate', { ...buildTask('debounced'), debounce });

        expect(response.status).toBe(200);
        expect(spy).toHaveBeenCalledExactlyOnceWith(metrics.Types.ORCH_TASKS_DEBOUNCED, 1, { primitive: 'action' });
        await expect(response.json()).resolves.toStrictEqual({ taskId: 'task-first', retryKey: 'retry-first', debounced: true });
        expect(immediate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'debounced' }), { debounce });
    });

    it.each([
        { reason: 'an empty key', body: { debounce: { key: '', ttlMs: 60_000 } } },
        { reason: 'a key longer than 1024 characters', body: { debounce: { key: 'k'.repeat(1025), ttlMs: 60_000 } } },
        { reason: 'a key that is not printable ASCII', body: { debounce: { key: 'cl\u00e9', ttlMs: 60_000 } } },
        { reason: 'a TTL of zero', body: { debounce: { key: 'debounce-key', ttlMs: 0 } } },
        { reason: 'a fractional TTL', body: { debounce: { key: 'debounce-key', ttlMs: 1.5 } } },
        { reason: 'a TTL above the scheduler limit', body: { debounce: { key: 'debounce-key', ttlMs: 24 * 60 * 60 * 1000 + 1 } } },
        { reason: 'no TTL', body: { debounce: { key: 'debounce-key' } } },
        { reason: 'an unknown field', body: { debounce: { key: 'debounce-key', ttlMs: 60_000, fingerprint: 'abc' } } },
        { reason: 'retries', body: { debounce: { key: 'debounce-key', ttlMs: 60_000 }, retry: { count: 0, max: 1 } } }
    ])('rejects a debounce with $reason', async ({ body }) => {
        const response = await post('/v1/immediate', { ...buildTask('invalid-debounce'), ...body });

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: { code: 'invalid_request' } });
        expect(immediate).not.toHaveBeenCalled();
    });

    it('rejects a debounce on the batch route', async () => {
        const response = await post('/v1/immediate/batch', { tasks: [{ ...buildTask('batch-debounce'), debounce: { key: 'debounce-key', ttlMs: 60_000 } }] });

        expect(response.status).toBe(400);
        expect(immediateBatch).not.toHaveBeenCalled();
    });
});

function buildTask(name: string, rateLimitKey?: string) {
    return {
        name,
        ...(rateLimitKey === undefined ? {} : { rateLimitKey }),
        ownerKey: '',
        group: { key: 'group', maxConcurrency: 0 },
        retry: { count: 0, max: 0 },
        timeoutSettingsInSecs: { createdToStarted: 30, startedToCompleted: 30, heartbeat: 60 },
        args: {
            type: 'action',
            actionName: 'action',
            connection: { id: 1, connection_id: 'connection', provider_config_key: 'provider', environment_id: 1 },
            activityLogId: 'activity',
            input: {},
            async: false
        }
    };
}

async function post(path: string, body: unknown): Promise<Response> {
    return await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
    });
}
