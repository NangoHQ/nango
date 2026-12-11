import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Err, Ok } from '@nangohq/utils';

import { PersistClient } from './clients/persist.js';
import { RunnerMonitor } from './monitor.js';

import type { DBSyncConfig, NangoProps, ScriptType } from '@nangohq/types';

vi.hoisted(() => {
    vi.stubEnv('RUNNER_NODE_ID', '1');
});

function createNangoProps(overrides: { scriptType: ScriptType; syncId: string; environmentId: number }): NangoProps {
    return {
        scriptType: overrides.scriptType,
        host: 'http://localhost:3003',
        connectionId: 'connection-id',
        environmentId: overrides.environmentId,
        environmentName: 'dev',
        providerConfigKey: 'provider-config-key',
        provider: 'provider',
        activityLogId: '1',
        secretKey: 'secret-key',
        nangoConnectionId: 1,
        syncId: overrides.syncId,
        syncJobId: 1,
        lastSyncDate: new Date(),
        attributes: {},
        track_deletes: false,
        syncConfig: {} as DBSyncConfig,
        debug: false,
        startedAt: new Date(),
        team: { id: 1, name: 'dev' },
        logger: { level: 'off' },
        runnerFlags: {
            validateActionInput: false,
            validateActionOutput: false,
            validateSyncMetadata: false,
            validateSyncRecords: false,
            exportRunnerTelemetry: false
        },
        endUser: null,
        heartbeatTimeoutSecs: 30
    };
}

function createPersistClientMock() {
    const putSyncConflict = vi.fn().mockResolvedValue(Ok(undefined));
    const deleteSyncConflict = vi.fn().mockResolvedValue(Ok(undefined));
    return {
        // The real refresh, on top of the mocked calls
        client: { putSyncConflict, deleteSyncConflict, refreshSyncConflict: PersistClient.prototype.refreshSyncConflict } as unknown as PersistClient,
        putSyncConflict,
        deleteSyncConflict
    };
}

describe('RunnerMonitor conflict tracking', () => {
    let monitor: RunnerMonitor;

    beforeEach(() => {
        vi.spyOn(global, 'setInterval').mockImplementation(() => null as unknown as NodeJS.Timeout);
        vi.spyOn(global, 'setTimeout').mockImplementation(() => null as unknown as NodeJS.Timeout);
        monitor = new RunnerMonitor({ runnerId: 1 });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('distributed conflicts', () => {
        let putSyncConflict: ReturnType<typeof vi.fn>;
        let deleteSyncConflict: ReturnType<typeof vi.fn>;
        let persistClient: PersistClient;

        beforeEach(() => {
            const mock = createPersistClientMock();
            putSyncConflict = mock.putSyncConflict;
            deleteSyncConflict = mock.deleteSyncConflict;
            persistClient = mock.client;
        });

        describe('track', () => {
            it('acquires sync conflict lock when scriptType is sync', async () => {
                const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-123', environmentId: 1 });
                await monitor.track(nangoProps, 'task-1', { persistClient });

                expect(putSyncConflict).toHaveBeenCalledWith({
                    environmentId: 1,
                    scriptType: 'sync',
                    syncId: 'sync-123',
                    taskId: 'task-1',
                    refresh: false,
                    ttlMs: expect.any(Number)
                });
            });

            it('does not acquire sync conflict lock when scriptType is not sync', async () => {
                const nangoProps = createNangoProps({ scriptType: 'webhook', syncId: 'webhook-789', environmentId: 1 });
                await monitor.track(nangoProps, 'task-3', { persistClient });

                expect(putSyncConflict).not.toHaveBeenCalled();
            });

            it('removes tracked entry when sync conflict acquisition fails', async () => {
                const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-conflict', environmentId: 1 });
                await monitor.track(nangoProps, 'task-1', { persistClient });
                putSyncConflict.mockResolvedValueOnce(Err(new Error('Conflicting sync detected')));

                await expect(monitor.track(nangoProps, 'task-2', { persistClient })).rejects.toThrow('Conflicting sync detected');

                expect((monitor as unknown as { tracked: Map<string, unknown> }).tracked.size).toBe(1);
                expect((monitor as unknown as { tracked: Map<string, unknown> }).tracked.has('task-2')).toBe(false);
            });

            it('tells a lock already held by the same task apart from a conflict', async () => {
                const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-same-task', environmentId: 1 });
                putSyncConflict.mockResolvedValueOnce(Err(new Error('Sync conflict lock held by the same task')));

                await expect(monitor.track(nangoProps, 'task-1', { persistClient })).rejects.toThrow('Sync conflict lock held by the same task');
            });
        });

        describe('untrack', () => {
            it('releases sync conflict lock when task had tracked sync', async () => {
                const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-untrack', environmentId: 1 });
                await monitor.track(nangoProps, 'task-untrack', { persistClient });
                await monitor.untrack('task-untrack');

                expect(deleteSyncConflict).toHaveBeenCalledWith({
                    environmentId: 1,
                    scriptType: 'sync',
                    syncId: 'sync-untrack',
                    taskId: 'task-untrack'
                });
            });

            it('does not release the lock again after an early release', async () => {
                const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-early', environmentId: 1 });
                await monitor.track(nangoProps, 'task-early', { persistClient });

                await monitor.releaseConflict('task-early');
                await monitor.untrack('task-early');

                expect(deleteSyncConflict).toHaveBeenCalledTimes(1);
            });
        });

        describe('trackForConflicts', () => {
            it('refreshes sync conflict lock via persist client', async () => {
                const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-refresh', environmentId: 1 });
                await monitor.track(nangoProps, 'task-refresh', { persistClient });

                await monitor.trackForConflicts('task-refresh', { refresh: true });

                expect(putSyncConflict).toHaveBeenLastCalledWith({
                    environmentId: 1,
                    scriptType: 'sync',
                    syncId: 'sync-refresh',
                    taskId: 'task-refresh',
                    refresh: true,
                    ttlMs: expect.any(Number)
                });
            });

            it('does not take the lock again once it was released', async () => {
                const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-released', environmentId: 1 });
                await monitor.track(nangoProps, 'task-released', { persistClient });
                await monitor.releaseConflict('task-released');
                putSyncConflict.mockClear();

                await monitor.trackForConflicts('task-released', { refresh: true });

                expect(putSyncConflict).not.toHaveBeenCalled();
            });

            it('takes an expired lock again when it is free', async () => {
                const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-expired', environmentId: 1 });
                await monitor.track(nangoProps, 'task-expired', { persistClient });
                putSyncConflict.mockClear();
                putSyncConflict.mockResolvedValueOnce(Err(new Error('Sync conflict lock lost')));

                await monitor.trackForConflicts('task-expired', { refresh: true });

                expect(putSyncConflict).toHaveBeenCalledTimes(2);
                expect(putSyncConflict).toHaveBeenLastCalledWith(expect.objectContaining({ taskId: 'task-expired', refresh: false }));
            });

            it('reports a conflict when another run took the lost lock', async () => {
                const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-taken', environmentId: 1 });
                await monitor.track(nangoProps, 'task-taken', { persistClient });
                putSyncConflict.mockResolvedValueOnce(Err(new Error('Sync conflict lock lost')));
                putSyncConflict.mockResolvedValueOnce(Err(new Error('Conflicting sync detected')));

                await expect(monitor.trackForConflicts('task-taken', { refresh: true })).rejects.toThrow('Conflicting sync detected');
            });

            it('does not take the lock again when it was released during the refresh', async () => {
                const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-race', environmentId: 1 });
                await monitor.track(nangoProps, 'task-race', { persistClient });
                putSyncConflict.mockClear();
                putSyncConflict.mockImplementationOnce(async () => {
                    await monitor.releaseConflict('task-race');
                    return Err(new Error('Sync conflict lock lost'));
                });

                await monitor.trackForConflicts('task-race', { refresh: true });

                expect(putSyncConflict).toHaveBeenCalledTimes(1);
            });
        });
    });

    describe('local conflicts', () => {
        it('tracks sync conflicts in-process when no persist client is passed', async () => {
            const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-local', environmentId: 1 });
            await monitor.track(nangoProps, 'task-local');

            await expect(monitor.track(nangoProps, 'task-local-2')).rejects.toThrow('Conflicting sync detected');
            expect((monitor as unknown as { tracked: Map<string, unknown> }).tracked.size).toBe(1);
            expect((monitor as unknown as { tracked: Map<string, unknown> }).tracked.has('task-local-2')).toBe(false);
        });

        it('releases local sync conflict on untrack', async () => {
            const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-release', environmentId: 1 });
            await monitor.track(nangoProps, 'task-release');
            await monitor.untrack('task-release');

            await expect(monitor.track(nangoProps, 'task-release-2')).resolves.toBeUndefined();
        });

        it('refreshes local sync conflict on heartbeat', async () => {
            const nangoProps = createNangoProps({ scriptType: 'sync', syncId: 'sync-heartbeat', environmentId: 1 });
            await monitor.track(nangoProps, 'task-heartbeat');

            await expect(monitor.trackForConflicts('task-heartbeat', { refresh: true })).resolves.toBeUndefined();
        });
    });
});
