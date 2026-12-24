import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Err, Ok } from '@nangohq/utils';

import type { Context } from 'aws-lambda';

const mocks = vi.hoisted(() => ({
    putSyncConflict: vi.fn(),
    deleteSyncConflict: vi.fn(),
    putTask: vi.fn(),
    exec: vi.fn(),
    s3Send: vi.fn()
}));

vi.mock('@nangohq/runner', () => ({
    abortCheckIntervalMs: 1000,
    heartbeatIntervalMs: 1000,
    syncConflictTtlMs: 1000,
    SYNC_CONFLICT_ERROR_MESSAGE: 'Conflicting sync detected',
    SYNC_CONFLICT_ERROR_TYPE: 'sync_conflict',
    SYNC_CONFLICT_SAME_TASK_ERROR_MESSAGE: 'Sync conflict lock held by the same task',
    exec: mocks.exec,
    jobsClient: { putTask: mocks.putTask },
    HttpLocks: class {},
    PersistClient: class {
        putSyncConflict = mocks.putSyncConflict;
        deleteSyncConflict = mocks.deleteSyncConflict;
    }
}));
vi.mock('@nangohq/shared', () => ({ loadProviders: vi.fn() }));
vi.mock('@aws-sdk/client-s3', () => ({
    S3Client: class {
        send = mocks.s3Send;
    },
    GetObjectCommand: class {},
    DeleteObjectCommand: class {}
}));
// The schema has its own tests
vi.mock('./schemas.js', () => ({ lambdaInvocationSchema: { parse: (event: unknown) => event } }));

const { handler } = await import('./index.js');

const context = { memoryLimitInMB: '1024' } as unknown as Context;
const event = {
    taskId: 'task-1',
    internalAuthToken: 'token',
    code: 'exports.default = async () => []',
    codeParams: {},
    nangoProps: {
        scriptType: 'sync',
        syncId: '00000000-0000-0000-0000-000000000001',
        environmentId: 1,
        connectionId: 'conn-1',
        syncConfig: { sync_name: 'my-sync' },
        team: { id: 1 }
    }
};

describe('lambda handler sync conflict', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.putTask.mockResolvedValue({ isErr: () => false });
    });

    it('reports a sync conflict to jobs without running or releasing the lock', async () => {
        mocks.putSyncConflict.mockResolvedValue(Err(new Error('Conflicting sync detected')));

        await expect(handler(event, context)).resolves.toBeUndefined();

        expect(mocks.putTask).toHaveBeenCalledTimes(1);
        expect(mocks.putTask.mock.calls[0]?.[0]).toMatchObject({
            taskId: 'task-1',
            internalAuthToken: 'token',
            functionRuntime: 'lambda',
            error: { type: 'sync_conflict', status: 409 }
        });
        expect(mocks.exec).not.toHaveBeenCalled();
        // The lock is the other run's
        expect(mocks.deleteSyncConflict).not.toHaveBeenCalled();
    });

    it('still throws when tracking the lock fails for another reason', async () => {
        mocks.putSyncConflict.mockResolvedValue(Err(new Error('persist unavailable')));

        await expect(handler(event, context)).rejects.toThrow('persist unavailable');

        expect(mocks.putTask).not.toHaveBeenCalled();
        expect(mocks.exec).not.toHaveBeenCalled();
    });

    it('ignores a repeated delivery of a task that is already running', async () => {
        mocks.putSyncConflict.mockResolvedValue(Err(new Error('Sync conflict lock held by the same task')));

        await expect(handler(event, context)).resolves.toBeUndefined();

        expect(mocks.putTask).not.toHaveBeenCalled();
        expect(mocks.exec).not.toHaveBeenCalled();
        expect(mocks.deleteSyncConflict).not.toHaveBeenCalled();
    });

    it('releases its lock once, before reporting the result', async () => {
        mocks.putSyncConflict.mockResolvedValue(Ok(undefined));
        mocks.deleteSyncConflict.mockResolvedValue(Ok(undefined));
        mocks.exec.mockResolvedValue(Ok({ output: [], telemetryBag: { customLogs: 0, proxyCalls: 0, durationMs: 0, memoryGb: 1 }, checkpoints: null }));

        await handler(event, context);

        expect(mocks.putSyncConflict.mock.calls[0]?.[0]).toMatchObject({ taskId: 'task-1' });
        expect(mocks.deleteSyncConflict).toHaveBeenCalledTimes(1);
        expect(mocks.deleteSyncConflict.mock.calls[0]?.[0]).toMatchObject({ taskId: 'task-1' });
        expect(mocks.deleteSyncConflict.mock.invocationCallOrder[0]).toBeLessThan(mocks.putTask.mock.invocationCallOrder[0] ?? 0);
    });

    it('reports a failure before the code runs with its nangoProps, so jobs records it', async () => {
        mocks.putSyncConflict.mockResolvedValue(Ok(undefined));
        mocks.deleteSyncConflict.mockResolvedValue(Ok(undefined));

        await handler({ ...event, code: '' }, context);

        expect(mocks.exec).not.toHaveBeenCalled();
        expect(mocks.putTask).toHaveBeenCalledTimes(1);
        expect(mocks.putTask.mock.calls[0]?.[0]).toMatchObject({
            taskId: 'task-1',
            nangoProps: { syncId: event.nangoProps.syncId },
            error: { type: 'function_internal_error', payload: { message: 'No code found' } }
        });
    });
});
