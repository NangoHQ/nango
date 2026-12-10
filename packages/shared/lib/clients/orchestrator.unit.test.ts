import { describe, expect, it, vi } from 'vitest';

import { Err, Ok } from '@nangohq/utils';

import { Orchestrator } from './orchestrator.js';

import type { CallerDebounce, OrchestratorClientInterface } from './orchestrator.js';
import type { LogContext } from '@nangohq/logs';
import type { OrchestratorSchedule, SchedulesReturn } from '@nangohq/nango-orchestrator';
import type { ConnectionJobs, DBConnection, DBEnvironment } from '@nangohq/types';

function schedule(name: string): OrchestratorSchedule {
    return { id: name, name, frequencyMs: 60_000, state: 'STARTED', nextDueDate: null };
}

function mockClient(searchSchedules: OrchestratorClientInterface['searchSchedules']): OrchestratorClientInterface {
    return { searchSchedules } as unknown as OrchestratorClientInterface;
}

function syncs(count: number, environmentId = 1) {
    return Array.from({ length: count }, (_, i) => ({ syncId: `sync-${i}`, environmentId }));
}

function echoingClient() {
    return vi.fn(({ scheduleNames }: { scheduleNames: string[]; limit: number }): Promise<SchedulesReturn> => {
        return Promise.resolve(Ok(scheduleNames.map(schedule)));
    });
}

describe('Orchestrator.searchSchedules', () => {
    it('splits requests so no batch exceeds the search limit', async () => {
        const searchSchedules = echoingClient();

        const res = await new Orchestrator(mockClient(searchSchedules)).searchSchedules(syncs(2500));

        expect(res.isOk()).toBe(true);
        expect(searchSchedules.mock.calls.map(([{ scheduleNames }]) => scheduleNames.length)).toEqual([1000, 1000, 500]);
        for (const [{ scheduleNames, limit }] of searchSchedules.mock.calls) {
            expect(limit).toBe(scheduleNames.length);
        }
    });

    it('merges every batch into one map keyed by sync id', async () => {
        const res = await new Orchestrator(mockClient(echoingClient())).searchSchedules(syncs(2500));

        const map = res.unwrap();
        expect(map.size).toBe(2500);
        // sync-1500 falls in the second batch.
        expect(map.get('sync-1500')?.name).toBe('environment:1:sync:sync-1500');
    });

    it('fails when a later batch fails', async () => {
        const searchSchedules = vi.fn(({ scheduleNames }: { scheduleNames: string[]; limit: number }): Promise<SchedulesReturn> => {
            if (searchSchedules.mock.calls.length > 1) {
                return Promise.resolve(Err(new Error('boom')));
            }
            return Promise.resolve(Ok(scheduleNames.map(schedule)));
        });

        const res = await new Orchestrator(mockClient(searchSchedules)).searchSchedules(syncs(1500));

        expect(res.isErr()).toBe(true);
        expect(searchSchedules).toHaveBeenCalledTimes(2);
    });

    it('does not call the orchestrator when there are no syncs', async () => {
        const searchSchedules = echoingClient();

        const res = await new Orchestrator(mockClient(searchSchedules)).searchSchedules([]);

        expect(res.unwrap().size).toBe(0);
        expect(searchSchedules).not.toHaveBeenCalled();
    });
});

describe('Orchestrator debounce', () => {
    const functionUuid = '11111111-1111-4111-8111-111111111111';
    const environment = { id: 7 } as DBEnvironment;
    const connection = { id: 42, connection_id: 'conn', provider_config_key: 'github', environment_id: 7 } as ConnectionJobs;
    const logCtx = { id: 'log-1', enrichOperation: vi.fn(), info: vi.fn() } as unknown as LogContext;
    const completedAt = '2026-12-09T10:00:00.000Z';

    function invoke(executeFunction: OrchestratorClientInterface['executeFunction'], debounce?: CallerDebounce) {
        return new Orchestrator({ executeFunction } as unknown as OrchestratorClientInterface).invokeFunction({
            environment,
            connection,
            functionUuid,
            trigger: { kind: 'invoke', input: null, connection: { connectionId: 'conn', integrationId: 'github' } },
            async: false,
            retryMax: 0,
            maxConcurrency: 0,
            debounce,
            logCtx
        });
    }

    it('puts the environment, the connection and the function in front of the key of a function', async () => {
        const executeFunction = vi.fn().mockResolvedValue(Ok({ kind: 'completed', output: { ok: true }, debounced: false, completedAt }));

        await invoke(executeFunction, { key: 'caller-key', ttlMs: 60_000 });

        expect(executeFunction).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ debounce: { key: `environment:7:connection:42:function:${functionUuid}:caller-key`, ttlMs: 60_000 } })
        );
    });

    it('sends no debounce key when the caller gives none', async () => {
        const executeFunction = vi.fn().mockResolvedValue(Ok({ kind: 'completed', output: { ok: true }, debounced: false, completedAt }));

        const res = await invoke(executeFunction);

        expect(res.unwrap()).toStrictEqual({ data: { ok: true } });
        expect(executeFunction.mock.calls[0]![0]).not.toHaveProperty('debounce');
    });

    it.each([
        {
            outcome: 'succeeded',
            result: Ok({ kind: 'completed', output: { ok: true }, debounced: true, completedAt }),
            debounced: { status: 'succeeded', completedAt, output: { ok: true } }
        },
        {
            outcome: 'failed',
            result: Err({
                name: 'task_failed_error',
                message: 'failed',
                payload: { type: 'function_execution_failure', payload: { reason: 'boom' } },
                debounced: true,
                completedAt
            }),
            debounced: { status: 'failed', completedAt, error: expect.objectContaining({ type: 'function_execution_failure', payload: { reason: 'boom' } }) }
        },
        {
            outcome: 'expired',
            result: Err({ name: 'task_expired_error', message: 'expired', payload: null, debounced: true, completedAt }),
            debounced: { status: 'failed', completedAt, error: expect.objectContaining({ type: 'function_failure', payload: { error: 'expired' } }) }
        }
    ])('reports the first call when it $outcome', async ({ result, debounced }) => {
        const res = await invoke(vi.fn().mockResolvedValue(result), { key: 'caller-key', ttlMs: 60_000 });

        expect(res.unwrap()).toStrictEqual({ debounced });
    });

    it.each([
        { reason: 'the task of this call failed', error: { name: 'task_failed_error', message: 'failed', payload: { message: 'boom' }, debounced: false } },
        {
            reason: 'the wait for a reused task ran out',
            error: { name: 'fetch_failed', message: 'failed', payload: { response: { error: { code: 'timeout' } } }, debounced: true }
        }
    ])('returns an error when $reason', async ({ error }) => {
        const res = await invoke(vi.fn().mockResolvedValue(Err(error)), { key: 'caller-key', ttlMs: 60_000 });

        expect(res.isErr()).toBe(true);
    });

    it.each([false, true])('does not call the client for an action with retries and a debounce key (async: %s)', async (async) => {
        const client = { executeAction: vi.fn(), executeActionAsync: vi.fn() };

        const res = await new Orchestrator(client as unknown as OrchestratorClientInterface).triggerAction({
            accountId: 1,
            connection: { id: 42, connection_id: 'conn', provider_config_key: 'github', environment_id: 7 } as DBConnection,
            actionName: 'create-issue',
            input: { title: 'x' },
            retryMax: 1,
            async,
            maxConcurrency: 0,
            debounce: { key: 'caller-key', ttlMs: 60_000 },
            logCtx
        });

        expect(res.isErr()).toBe(true);
        expect(client.executeAction).not.toHaveBeenCalled();
        expect(client.executeActionAsync).not.toHaveBeenCalled();
    });

    it('sends the key of an asynchronous action to the client, which rejects it', async () => {
        const executeActionAsync = vi.fn().mockResolvedValue(Err({ name: 'not_supported', message: 'Debounce is not supported', payload: {} }));

        const res = await new Orchestrator({ executeActionAsync } as unknown as OrchestratorClientInterface).triggerAction({
            accountId: 1,
            connection: { id: 42, connection_id: 'conn', provider_config_key: 'github', environment_id: 7 } as DBConnection,
            actionName: 'create-issue',
            input: { title: 'x' },
            retryMax: 0,
            async: true,
            maxConcurrency: 0,
            debounce: { key: 'caller-key', ttlMs: 60_000 },
            logCtx
        });

        expect(executeActionAsync).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ debounce: { key: 'environment:7:connection:42:function:create-issue:caller-key', ttlMs: 60_000 } })
        );
        expect(res.isErr()).toBe(true);
    });

    it('puts the environment, the connection and the action name in front of the key of an action', async () => {
        const executeAction = vi.fn().mockResolvedValue(Ok({ output: { ok: true }, debounced: true, completedAt }));

        const res = await new Orchestrator({ executeAction } as unknown as OrchestratorClientInterface).triggerAction({
            accountId: 1,
            connection: { id: 42, connection_id: 'conn', provider_config_key: 'github', environment_id: 7 } as DBConnection,
            actionName: 'create-issue',
            input: { title: 'x' },
            retryMax: 0,
            async: false,
            maxConcurrency: 0,
            debounce: { key: 'caller-key', ttlMs: 60_000 },
            logCtx
        });

        expect(executeAction).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ debounce: { key: 'environment:7:connection:42:function:create-issue:caller-key', ttlMs: 60_000 } })
        );
        expect(res.unwrap()).toStrictEqual({ debounced: { status: 'succeeded', completedAt, output: { ok: true } } });
    });
});
