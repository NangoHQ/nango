import { getKVStore } from '@nangohq/kvstore';
import { Err, Ok } from '@nangohq/utils';

import { envs } from '../env.js';
import * as locks from './locks.js';

import type { Result } from '@nangohq/utils';

function abortKey(taskId: string): string {
    return `function:${taskId}:abort`;
}

function conflictKey(environmentId: number, scriptType: string, syncId: string): string {
    return `function:${environmentId}:${scriptType}:${syncId}`;
}

function abortTtlMs(): number {
    return envs.RUNNER_ABORT_CHECK_INTERVAL_MS * 5;
}

async function getStore() {
    return getKVStore('customer');
}

export async function setAbortFlag(taskId: string): Promise<Result<void>> {
    try {
        const store = await getStore();
        await store.set(abortKey(taskId), '1', { ttlMs: abortTtlMs() });
        return Ok(undefined);
    } catch (err: unknown) {
        return Err(new Error(`Error setting abort flag for task: ${taskId}`, { cause: err }));
    }
}

export async function isAbortFlagSet(taskId: string): Promise<Result<boolean>> {
    try {
        const store = await getStore();
        const aborted = await store.exists(abortKey(taskId));
        return Ok(aborted);
    } catch (err: unknown) {
        return Err(new Error(`Error checking abort flag for task: ${taskId}`, { cause: err }));
    }
}

export const SYNC_CONFLICT_ERROR_MESSAGE = 'Conflicting sync detected';
// The lock is already held by the same task, e.g. a repeated delivery of it
export const SYNC_CONFLICT_SAME_TASK_ERROR_MESSAGE = 'Sync conflict lock held by the same task';

export async function acquireSyncConflict({
    environmentId,
    scriptType,
    syncId,
    taskId,
    refresh,
    ttlMs
}: {
    environmentId: number;
    scriptType: string;
    syncId: string;
    taskId?: string | undefined;
    refresh: boolean;
    ttlMs: number;
}): Promise<Result<void>> {
    if (scriptType !== 'sync') {
        return Ok(undefined);
    }

    const key = conflictKey(environmentId, scriptType, syncId);
    try {
        const store = await getStore();

        // Extend only our own lock: never recreate one that was released, or take over another task's
        if (refresh && taskId) {
            if (!(await store.setIfValueEquals(key, taskId, taskId, ttlMs))) {
                // Expired, or now held by another task
                return Err(new Error('Sync conflict lock lost'));
            }
            return Ok(undefined);
        }

        const take = async (): Promise<boolean> => {
            try {
                await store.set(key, taskId ?? '1', { canOverride: refresh, ttlMs });
                return true;
            } catch (err: unknown) {
                if (err instanceof Error && err.message.includes('set_key_already_exists')) {
                    return false;
                }
                throw err;
            }
        };
        if (await take()) {
            return Ok(undefined);
        }

        const holder = await store.get(key);
        // Released between the two calls: try once more
        if (holder === null && (await take())) {
            return Ok(undefined);
        }
        return Err(new Error(taskId && holder === taskId ? SYNC_CONFLICT_SAME_TASK_ERROR_MESSAGE : SYNC_CONFLICT_ERROR_MESSAGE));
    } catch (err: unknown) {
        return Err(new Error('Failed to track sync for conflicts', { cause: err }));
    }
}

export async function releaseSyncConflict({
    environmentId,
    scriptType,
    syncId,
    taskId
}: {
    environmentId: number;
    scriptType: string;
    syncId: string;
    taskId?: string | undefined;
}): Promise<Result<void>> {
    if (scriptType !== 'sync') {
        return Ok(undefined);
    }

    try {
        const store = await getStore();
        const key = conflictKey(environmentId, scriptType, syncId);
        // Only release our own lock: another run may already hold it
        if (taskId) {
            await store.deleteIfValueEquals(key, taskId);
        } else {
            await store.delete(key);
        }
        return Ok(undefined);
    } catch (err: unknown) {
        return Err(new Error('Failed to untrack sync', { cause: err }));
    }
}

export async function tryAcquireLock(params: { namespace: number; owner: string; key: string; ttlMs: number }): Promise<Result<boolean>> {
    const store = await getStore();
    return locks.tryAcquireLock(store, params);
}

export async function releaseLock(params: { namespace: number; owner: string; key: string }): Promise<Result<boolean>> {
    const store = await getStore();
    return locks.releaseLock(store, params);
}

export async function releaseAllLocks(params: { namespace: number; owner: string }): Promise<Result<void>> {
    const store = await getStore();
    return locks.releaseAllLocks(store, params);
}

export async function hasLock(params: { namespace: number; owner: string; key: string }): Promise<Result<boolean>> {
    const store = await getStore();
    return locks.hasLock(store, params);
}
