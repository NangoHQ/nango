import { beforeEach, describe, expect, it, vi } from 'vitest';

import { handle } from './handler.js';

import type { NangoProps } from '@nangohq/types';

const mocks = vi.hoisted(() => ({
    handleSyncConflict: vi.fn(),
    handleSyncError: vi.fn(),
    handleSyncSuccess: vi.fn(),
    handleActionError: vi.fn(),
    recordFunctionExecution: vi.fn()
}));

vi.mock('../sync.js', () => ({
    handleSyncConflict: mocks.handleSyncConflict,
    handleSyncError: mocks.handleSyncError,
    handleSyncSuccess: mocks.handleSyncSuccess
}));
vi.mock('../action.js', () => ({ handleActionError: mocks.handleActionError, handleActionSuccess: vi.fn() }));
vi.mock('../function.js', () => ({ handleFunctionError: vi.fn(), handleFunctionSuccess: vi.fn() }));
vi.mock('../onEvent.js', () => ({ handleOnEventError: vi.fn(), handleOnEventSuccess: vi.fn() }));
vi.mock('../webhook.js', () => ({ handleWebhookError: vi.fn(), handleWebhookSuccess: vi.fn() }));
vi.mock('../metrics.js', () => ({ recordFunctionExecution: mocks.recordFunctionExecution }));

function payload(scriptType: NangoProps['scriptType'], errorType: string) {
    return {
        taskId: 'task-1',
        nangoProps: { scriptType, team: { id: 1 }, syncConfig: { sync_name: 'my-sync' } } as unknown as NangoProps,
        telemetryBag: { customLogs: 0, proxyCalls: 0, durationMs: 0, memoryGb: 1 },
        functionRuntime: 'lambda' as const,
        checkpoints: null,
        error: { type: errorType, payload: {}, status: 409 }
    };
}

describe('handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('skips a sync whose runtime reported a sync conflict, instead of failing it', async () => {
        const p = payload('sync', 'sync_conflict');
        await handle(p);

        expect(mocks.handleSyncConflict).toHaveBeenCalledWith({ taskId: 'task-1', nangoProps: p.nangoProps });
        expect(mocks.handleSyncError).not.toHaveBeenCalled();
        expect(mocks.recordFunctionExecution).not.toHaveBeenCalled();
    });

    it('fails a sync on any other error', async () => {
        await handle(payload('sync', 'script_internal_error'));

        expect(mocks.handleSyncError).toHaveBeenCalled();
        expect(mocks.handleSyncConflict).not.toHaveBeenCalled();
    });

    it('only treats sync_conflict as a skip for syncs', async () => {
        await handle(payload('action', 'sync_conflict'));

        expect(mocks.handleActionError).toHaveBeenCalled();
        expect(mocks.handleSyncConflict).not.toHaveBeenCalled();
    });
});
