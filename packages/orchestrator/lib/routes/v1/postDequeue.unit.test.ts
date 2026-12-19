import { EventEmitter } from 'node:events';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Err, Ok } from '@nangohq/utils';

import { routeHandler } from './postDequeue.js';

import type { Scheduler, Task } from '@nangohq/scheduler';
import type { EndpointRequest } from '@nangohq/utils';

const taskCreatedEvent = 'task:created:function';
const task = { id: 'task-1' } as Task;

function startDequeue(dequeue: Scheduler['dequeue'], longPolling = true) {
    const eventEmitter = new EventEmitter();
    const { handler } = routeHandler({ dequeue } as Scheduler, eventEmitter);
    const response = Object.assign(new EventEmitter(), {
        locals: { parsedBody: { groupKeyPattern: 'function*', limit: 1, longPolling } },
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
        send: vi.fn(),
        destroyed: false,
        writableEnded: false
    });
    const endResponse = () => {
        response.writableEnded = true;
        return response;
    };
    response.json.mockImplementation(endResponse);
    response.send.mockImplementation(endResponse);
    const finished = handler({} as EndpointRequest, response as unknown as Parameters<typeof handler>[1], vi.fn());
    return { eventEmitter, response, finished };
}

describe('POST /v1/dequeue', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it.each(['initial', 'retry'] as const)('rechecks an empty %s dequeue if notified while it was in flight', async (attempt) => {
        const inFlight = Promise.withResolvers<Awaited<ReturnType<Scheduler['dequeue']>>>();
        const dequeue = vi.fn<Scheduler['dequeue']>();
        if (attempt === 'retry') {
            dequeue.mockResolvedValueOnce(Ok([]));
        }
        dequeue.mockReturnValueOnce(inFlight.promise).mockResolvedValueOnce(Ok([task]));
        const { eventEmitter, response, finished } = startDequeue(dequeue);

        if (attempt === 'retry') {
            await vi.advanceTimersByTimeAsync(0);
            eventEmitter.emit(taskCreatedEvent);
            await vi.advanceTimersByTimeAsync(0);
        }
        const callsWhileInFlight = attempt === 'initial' ? 1 : 2;
        expect(dequeue).toHaveBeenCalledTimes(callsWhileInFlight);

        eventEmitter.emit(taskCreatedEvent);
        eventEmitter.emit(taskCreatedEvent);
        await vi.advanceTimersByTimeAsync(0);
        expect(dequeue).toHaveBeenCalledTimes(callsWhileInFlight);

        inFlight.resolve(Ok([]));
        await vi.advanceTimersByTimeAsync(0);
        expect(dequeue).toHaveBeenCalledTimes(callsWhileInFlight + 1);
        expect(response.status).toHaveBeenCalledExactlyOnceWith(200);
        expect(response.json).toHaveBeenCalledExactlyOnceWith([task]);
        await finished;
        expect(eventEmitter.listenerCount(taskCreatedEvent)).toBe(0);
    });

    it('keeps the original deadline after an empty retry', async () => {
        const dequeue = vi.fn<Scheduler['dequeue']>().mockResolvedValue(Ok([]));
        const { eventEmitter, response, finished } = startDequeue(dequeue);

        await vi.advanceTimersByTimeAsync(9_000);
        eventEmitter.emit(taskCreatedEvent);
        await vi.advanceTimersByTimeAsync(999);
        expect(dequeue).toHaveBeenCalledTimes(2);
        expect(response.status).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        await finished;
        expect(response.status).toHaveBeenCalledExactlyOnceWith(200);
        expect(response.send).toHaveBeenCalledExactlyOnceWith([]);
        expect(eventEmitter.listenerCount(taskCreatedEvent)).toBe(0);
    });

    it('does not subscribe when long polling is disabled', async () => {
        const dequeue = vi.fn<Scheduler['dequeue']>().mockResolvedValue(Ok([]));
        const { eventEmitter, response, finished } = startDequeue(dequeue, false);

        expect(eventEmitter.listenerCount(taskCreatedEvent)).toBe(0);
        await finished;
        expect(dequeue).toHaveBeenCalledTimes(1);
        expect(response.json).toHaveBeenCalledExactlyOnceWith([]);
    });

    it('returns 500 and removes listeners when a dequeue retry fails', async () => {
        const message = 'Database unavailable';
        const dequeue = vi
            .fn<Scheduler['dequeue']>()
            .mockResolvedValueOnce(Ok([]))
            .mockResolvedValueOnce(Err(new Error(message)));
        const { eventEmitter, response, finished } = startDequeue(dequeue);

        await vi.advanceTimersByTimeAsync(0);
        eventEmitter.emit(taskCreatedEvent);
        await vi.advanceTimersByTimeAsync(0);

        expect(response.status).toHaveBeenCalledExactlyOnceWith(500);
        expect(response.json).toHaveBeenCalledExactlyOnceWith({ error: { code: 'dequeue_failed', message } });
        await finished;
        expect(eventEmitter.listenerCount(taskCreatedEvent)).toBe(0);
        expect(response.listenerCount('close')).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each(['destroyed', 'writableEnded'] as const)('cleans up without replying when the response closes with %s set', async (flag) => {
        const dequeue = vi.fn<Scheduler['dequeue']>().mockResolvedValue(Ok([]));
        const { eventEmitter, response, finished } = startDequeue(dequeue);

        await vi.advanceTimersByTimeAsync(0);
        expect(vi.getTimerCount()).toBe(1);
        response[flag] = true;
        response.emit('close');
        await vi.advanceTimersByTimeAsync(0);

        expect(eventEmitter.listenerCount(taskCreatedEvent)).toBe(0);
        expect(dequeue).toHaveBeenCalledTimes(1);
        expect(response.status).not.toHaveBeenCalled();
        await finished;
        expect(vi.getTimerCount()).toBe(0);
    });
});
