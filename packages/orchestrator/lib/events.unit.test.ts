import EventEmitter from 'node:events';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { envs } from './env.js';
import { TaskEventsHandler } from './events.js';

import type { Task } from '@nangohq/scheduler';
import type knex from 'knex';

class FakePgClient extends EventEmitter {
    query = vi.fn().mockResolvedValue(undefined);
}

it('reconnects after a client error', async ({ onTestFinished }) => {
    const original = new FakePgClient();
    const replacement = new FakePgClient();
    const acquireRawConnection = vi
        .fn()
        .mockResolvedValueOnce(original)
        .mockRejectedValueOnce(new Error('Database is restarting'))
        .mockResolvedValueOnce(replacement);
    const destroyRawConnection = vi.fn().mockResolvedValue(undefined);
    const db = { client: { acquireRawConnection, destroyRawConnection } } as unknown as knex.Knex;
    const handler = new TaskEventsHandler(db);
    onTestFinished(() => handler.disconnect());
    await handler.connect();

    const connected = vi.fn();
    handler.once('connected', connected);
    expect(() => original.emit('error', new Error('Connection reset'))).not.toThrow();
    original.emit('end');

    await vi.waitFor(() => expect(connected).toHaveBeenCalled());
    expect(acquireRawConnection).toHaveBeenCalledTimes(3);
    expect(destroyRawConnection).toHaveBeenCalledExactlyOnceWith(original);
    expect(replacement.query).toHaveBeenCalledWith('LISTEN nango_task_events');
});

describe('TaskEventsHandler task creation notifications', () => {
    const delay = envs.ORCHESTRATOR_TASK_CREATED_EVENT_DEBOUNCE_MS;
    const event = 'task:created:function';
    let emitter: TaskEventsHandler;

    beforeEach(() => {
        vi.useFakeTimers();
        emitter = new TaskEventsHandler({} as knex.Knex);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const createTask = (groupKey: string) => emitter.onCallbacks.CREATED({ groupKey } as Task);

    it('emits immediately and does not emit again if no events were suppressed', () => {
        const emit = vi.spyOn(emitter, 'emit').mockReturnValue(true);

        createTask('function:one');
        expect(emit.mock.calls).toEqual([[event]]);

        vi.advanceTimersByTime(delay);
        expect(emit.mock.calls).toEqual([[event]]);

        createTask('function:two');
        expect(emit.mock.calls).toEqual([[event], [event]]);
    });

    it('emits one trailing notification per window for suppressed events with the same prefix', () => {
        const emit = vi.spyOn(emitter, 'emit').mockReturnValue(true);

        createTask('function:one');
        createTask('function:two');
        createTask('function:three');
        expect(emit.mock.calls).toEqual([[event]]);

        vi.advanceTimersByTime(delay);
        expect(emit.mock.calls).toEqual([[event], [event]]);

        createTask('function:four');
        expect(emit.mock.calls).toEqual([[event], [event]]);

        vi.advanceTimersByTime(delay);
        expect(emit.mock.calls).toEqual([[event], [event], [event]]);
    });
});
