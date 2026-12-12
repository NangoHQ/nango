import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InMemoryKVStore } from '@nangohq/kvstore';

import {
    acquireSyncConflict,
    releaseSyncConflict,
    SYNC_CONFLICT_ERROR_MESSAGE,
    SYNC_CONFLICT_LOCK_LOST_ERROR_MESSAGE,
    SYNC_CONFLICT_SAME_TASK_ERROR_MESSAGE
} from './service.js';

import type * as KVStoreModule from '@nangohq/kvstore';

const store = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock('@nangohq/kvstore', async (importOriginal) => {
    const original = await importOriginal<typeof KVStoreModule>();
    return { ...original, getKVStore: () => Promise.resolve(store.current) };
});

const lock = { environmentId: 1, scriptType: 'sync', syncId: 'sync-1', ttlMs: 60_000 };

describe('sync conflict lock', () => {
    beforeEach(() => {
        store.current = new InMemoryKVStore();
    });

    afterEach(async () => {
        vi.useRealTimers();
        await (store.current as InMemoryKVStore).destroy();
    });

    it('refuses another task with a conflict', async () => {
        expect((await acquireSyncConflict({ ...lock, taskId: 'task-1', refresh: false })).isOk()).toBe(true);

        const res = await acquireSyncConflict({ ...lock, taskId: 'task-2', refresh: false });
        expect(res.isErr() && res.error.message).toBe(SYNC_CONFLICT_ERROR_MESSAGE);
    });

    it('tells a repeat of the task holding the lock apart from a conflict', async () => {
        await acquireSyncConflict({ ...lock, taskId: 'task-1', refresh: false });

        const res = await acquireSyncConflict({ ...lock, taskId: 'task-1', refresh: false });
        expect(res.isErr() && res.error.message).toBe(SYNC_CONFLICT_SAME_TASK_ERROR_MESSAGE);
    });

    it("doesn't release a lock another task holds", async () => {
        await acquireSyncConflict({ ...lock, taskId: 'task-1', refresh: false });
        await releaseSyncConflict({ ...lock, taskId: 'task-1' });
        await acquireSyncConflict({ ...lock, taskId: 'task-2', refresh: false });

        // A late release from task-1 leaves task-2's lock in place
        await releaseSyncConflict({ ...lock, taskId: 'task-1' });

        const res = await acquireSyncConflict({ ...lock, taskId: 'task-3', refresh: false });
        expect(res.isErr() && res.error.message).toBe(SYNC_CONFLICT_ERROR_MESSAGE);
    });

    it('keeps working for callers that send no task id', async () => {
        expect((await acquireSyncConflict({ ...lock, refresh: false })).isOk()).toBe(true);

        const res = await acquireSyncConflict({ ...lock, refresh: false });
        expect(res.isErr() && res.error.message).toBe(SYNC_CONFLICT_ERROR_MESSAGE);

        await releaseSyncConflict(lock);
        expect((await acquireSyncConflict({ ...lock, refresh: false })).isOk()).toBe(true);
    });

    it('extends its own lock on refresh', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        await acquireSyncConflict({ ...lock, ttlMs: 1000, taskId: 'task-1', refresh: false });

        vi.advanceTimersByTime(600);
        expect((await acquireSyncConflict({ ...lock, ttlMs: 1000, taskId: 'task-1', refresh: true })).isOk()).toBe(true);

        // Past the original expiry, still within the refreshed one
        vi.advanceTimersByTime(600);
        const res = await acquireSyncConflict({ ...lock, taskId: 'task-2', refresh: false });
        expect(res.isErr() && res.error.message).toBe(SYNC_CONFLICT_ERROR_MESSAGE);
    });

    it('does not bring back a released lock on refresh', async () => {
        await acquireSyncConflict({ ...lock, taskId: 'task-1', refresh: false });
        await releaseSyncConflict({ ...lock, taskId: 'task-1' });

        // A refresh that was already in flight when the lock was released
        const refresh = await acquireSyncConflict({ ...lock, taskId: 'task-1', refresh: true });
        expect(refresh.isErr()).toBe(true);

        expect((await acquireSyncConflict({ ...lock, taskId: 'task-2', refresh: false })).isOk()).toBe(true);
    });

    it('does not take over the lock of another task on refresh', async () => {
        await acquireSyncConflict({ ...lock, taskId: 'task-2', refresh: false });

        const refresh = await acquireSyncConflict({ ...lock, taskId: 'task-1', refresh: true });
        expect(refresh.isErr()).toBe(true);
        await releaseSyncConflict({ ...lock, taskId: 'task-1' });

        const res = await acquireSyncConflict({ ...lock, taskId: 'task-3', refresh: false });
        expect(res.isErr() && res.error.message).toBe(SYNC_CONFLICT_ERROR_MESSAGE);
    });

    it('adopts a lock taken without taskId on refresh', async () => {
        // Taken by an older persist, or by the runner's fallback
        await acquireSyncConflict({ ...lock, refresh: false });

        expect((await acquireSyncConflict({ ...lock, taskId: 'task-1', refresh: true })).isOk()).toBe(true);
        // Now held by task-1: released by it
        await releaseSyncConflict({ ...lock, taskId: 'task-1' });
        expect((await acquireSyncConflict({ ...lock, taskId: 'task-2', refresh: false })).isOk()).toBe(true);
    });

    it('reports a lost lock on refresh', async () => {
        await acquireSyncConflict({ ...lock, taskId: 'task-2', refresh: false });

        const refresh = await acquireSyncConflict({ ...lock, taskId: 'task-1', refresh: true });
        expect(refresh.isErr() && refresh.error.message).toBe(SYNC_CONFLICT_LOCK_LOST_ERROR_MESSAGE);
    });
});
