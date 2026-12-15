import EventEmitter from 'node:events';

import { expect, it, vi } from 'vitest';

import { TaskEventsHandler } from './events.js';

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
