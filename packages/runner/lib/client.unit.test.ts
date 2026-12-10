import { TRPCClientError } from '@trpc/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getRunnerClient, isSyncConflictError } from './client.js';
import { server } from './server.js';

import type { DBSyncConfig, NangoProps } from '@nangohq/types';
import type { Server } from 'node:http';

const httpOpts = {
    headersTimeoutMs: 3_000,
    connectTimeoutMs: 2_000,
    responseTimeoutMs: 5_000
};

describe('Runner client', () => {
    const port = 3095;
    const serverUrl = `http://localhost:${port}`;
    let client: ReturnType<typeof getRunnerClient>;
    let srv: Server;
    let connectionCount = 0;
    const nangoProps: NangoProps = {
        scriptType: 'sync',
        host: 'http://localhost:3003',
        connectionId: 'connection-id',
        environmentId: 1,
        providerConfigKey: 'provider-config-key',
        provider: 'provider',
        activityLogId: '1',
        secretKey: 'secret-key',
        environmentName: 'dev',
        nangoConnectionId: 1,
        syncId: 'sync-id',
        syncJobId: 1,
        lastSyncDate: new Date(),
        attributes: {},
        track_deletes: false,
        syncConfig: {} as DBSyncConfig,
        debug: false,
        startedAt: new Date(),
        runnerFlags: {} as any,
        endUser: null,
        team: { id: 1, name: 'team' },
        heartbeatTimeoutSecs: 30,
        logger: { level: 'off' }
    };

    beforeAll(() => {
        client = getRunnerClient(serverUrl, httpOpts);
        srv = server.listen(port);
        srv.on('connection', () => {
            connectionCount++;
        });
    });

    afterAll(() => {
        srv.close();
    });

    it('should get server health', async () => {
        const result = await client.health.query();
        expect(result).toEqual({ status: 'ok' });
    });

    it('should start script', async () => {
        const jsCode = `exports.default = async (nango) => [1, 2, 3]`;
        const taskId = 'task-id';
        const start = client.start.mutate({ taskId, nangoProps, code: jsCode });
        await expect(start).resolves.toEqual(true);
    });

    it('should refuse a second start of the same sync with CONFLICT', async () => {
        const slowCode = `exports.default = async (nango) => { await new Promise((resolve) => setTimeout(resolve, 5000)); return []; }`;
        const props = { ...nangoProps, syncId: 'conflict-sync-id' };
        await expect(client.start.mutate({ taskId: 'conflict-task-1', nangoProps: props, code: slowCode })).resolves.toEqual(true);

        try {
            const second = await client.start.mutate({ taskId: 'conflict-task-2', nangoProps: props, code: slowCode }).catch((err: unknown) => err);
            expect(isSyncConflictError(second)).toBe(true);
        } finally {
            await client.abort.mutate({ taskId: 'conflict-task-1' });
        }
    });

    it('should acknowledge a repeated start of a task it is already running, without a conflict', async () => {
        const slowCode = `exports.default = async (nango) => { await new Promise((resolve) => setTimeout(resolve, 5000)); return []; }`;
        const props = { ...nangoProps, syncId: 'repeat-sync-id' };
        await expect(client.start.mutate({ taskId: 'repeat-task', nangoProps: props, code: slowCode })).resolves.toEqual(true);

        try {
            await expect(client.start.mutate({ taskId: 'repeat-task', nangoProps: props, code: slowCode })).resolves.toEqual(true);
        } finally {
            await client.abort.mutate({ taskId: 'repeat-task' });
        }
    });

    it('should reuse connections across clients', async () => {
        const before = connectionCount;

        const first = getRunnerClient(serverUrl, httpOpts);
        await first.health.query();
        const second = getRunnerClient(serverUrl, httpOpts);
        await second.health.query();

        expect(connectionCount).toBe(before);
    });
});

type TRPCClientErrorOpts = NonNullable<ConstructorParameters<typeof TRPCClientError>[1]>;

function trpcError(message: string, code: string): Error {
    const opts = { result: { error: { code: -32000, message, data: { code } } } } as unknown as TRPCClientErrorOpts;
    return new TRPCClientError(message, opts);
}

describe('isSyncConflictError', () => {
    it('is true for a tRPC CONFLICT error', () => {
        expect(isSyncConflictError(trpcError('Conflicting sync detected', 'CONFLICT'))).toBe(true);
    });

    it('is false for other tRPC errors', () => {
        expect(isSyncConflictError(trpcError('boom', 'INTERNAL_SERVER_ERROR'))).toBe(false);
    });

    it('is false for plain errors', () => {
        expect(isSyncConflictError(new Error('Conflicting sync detected'))).toBe(false);
    });
});
