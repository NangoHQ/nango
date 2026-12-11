import { afterEach, describe, expect, it, vi } from 'vitest';

import { PersistClient } from './persist.js';

afterEach(() => {
    vi.unstubAllGlobals();
});

function ndjsonResponse(lines: unknown[], status = 200): Response {
    const body = lines.map((line) => JSON.stringify(line)).join('\n') + '\n';
    return new Response(body, { status, headers: { 'Content-Type': 'application/x-ndjson' } });
}

describe('PersistClient.deleteOutdatedRecords', () => {
    const call = (client: PersistClient) =>
        client.deleteOutdatedRecords({
            model: 'Model',
            environmentId: 1,
            nangoConnectionId: 2,
            syncId: 'sync-1',
            syncJobId: 3,
            activityLogId: 'log-1'
        });

    it('extracts deletedKeys from the terminal done line, ignoring progress lines', async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            ndjsonResponse([
                { status: 'in_progress', deleted: 3, page: 1 },
                { status: 'in_progress', deleted: 6, page: 2 },
                { status: 'in_progress', deleted: 9, page: 3 },
                { status: 'done', deletedKeys: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] }
            ])
        );
        vi.stubGlobal('fetch', fetchMock);

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isOk()).toBe(true);
        expect(res.unwrap()).toEqual({ deletedKeys: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] });
        expect(fetchMock).toHaveBeenCalledWith(
            expect.stringContaining('/environment/1/connection/2/sync/sync-1/job/3/outdated'),
            expect.objectContaining({ method: 'DELETE', body: expect.stringContaining('"model":"Model"') })
        );
    });

    it('requests a streamed NDJSON response via the Accept header, so persist can tell this client apart from a legacy one', async () => {
        const fetchMock = vi.fn().mockResolvedValue(ndjsonResponse([{ status: 'done', deletedKeys: ['x'] }]));
        vi.stubGlobal('fetch', fetchMock);

        const client = new PersistClient({ secretKey: 'secret' });
        await call(client);

        const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
        const headers = new Headers(options.headers);
        expect(headers.get('accept')).toEqual('application/x-ndjson');
    });

    it('rejects a done line whose deletedKeys is not an array of strings', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ndjsonResponse([{ status: 'done', deletedKeys: [1, 2, 3] }])));

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).toContain('unexpected response');
    });

    it('succeeds with no progress lines at all (single-batch delete)', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ndjsonResponse([{ status: 'done', deletedKeys: ['x'] }])));

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isOk()).toBe(true);
        expect(res.unwrap()).toEqual({ deletedKeys: ['x'] });
    });

    it('returns an Err when the terminal line reports an error', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(
                ndjsonResponse([
                    { status: 'in_progress', deleted: 3, page: 1 },
                    { status: 'error', error: { code: 'delete_outdated_records_failed', message: 'boom' } }
                ])
            )
        );

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).toContain('boom');
    });

    it('returns an Err for a non-ok HTTP status without treating the body as NDJSON', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'unauthorized' } }), { status: 401 })));

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).toContain('unauthorized');
    });

    it('returns an Err when the response body is empty', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 200 })));

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).toContain('stream ended without a terminal line');
    });

    it('returns an Err when the stream ends without a terminal done/error line', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(
                ndjsonResponse([
                    { status: 'in_progress', deleted: 3, page: 1 },
                    { status: 'in_progress', deleted: 6, page: 2 }
                ])
            )
        );

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).toContain('stream ended without a terminal line');
    });
});

describe('PersistClient.deleteHardAllRecords', () => {
    const call = (client: PersistClient) =>
        client.deleteHardAllRecords({
            model: 'Model',
            environmentId: 1,
            nangoConnectionId: 2,
            syncId: 'sync-1',
            syncJobId: 3
        });

    it('extracts deletedCount/hasMore from the terminal done line, ignoring progress lines', async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            ndjsonResponse([
                { status: 'in_progress', deleted: 3, page: 1 },
                { status: 'in_progress', deleted: 6, page: 2 },
                { status: 'done', deletedCount: 6, hasMore: true }
            ])
        );
        vi.stubGlobal('fetch', fetchMock);

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isOk()).toBe(true);
        expect(res.unwrap()).toEqual({ deletedCount: 6, hasMore: true });
        expect(fetchMock).toHaveBeenCalledWith(
            expect.stringContaining('/environment/1/connection/2/sync/sync-1/job/3/records/hard'),
            expect.objectContaining({ method: 'DELETE', body: expect.stringContaining('"model":"Model"') })
        );
    });

    it('requests a streamed NDJSON response via the Accept header, so persist can tell this client apart from a legacy one', async () => {
        const fetchMock = vi.fn().mockResolvedValue(ndjsonResponse([{ status: 'done', deletedCount: 0, hasMore: false }]));
        vi.stubGlobal('fetch', fetchMock);

        const client = new PersistClient({ secretKey: 'secret' });
        await call(client);

        const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
        const headers = new Headers(options.headers);
        expect(headers.get('accept')).toEqual('application/x-ndjson');
    });

    it('rejects a done line with a malformed shape', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ndjsonResponse([{ status: 'done', deletedCount: 'not-a-number', hasMore: false }])));

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).toContain('unexpected response');
    });

    it('succeeds with no progress lines at all (single-batch delete)', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ndjsonResponse([{ status: 'done', deletedCount: 42, hasMore: false }])));

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isOk()).toBe(true);
        expect(res.unwrap()).toEqual({ deletedCount: 42, hasMore: false });
    });

    it('returns an Err when the terminal line reports an error', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(
                ndjsonResponse([
                    { status: 'in_progress', deleted: 3, page: 1 },
                    { status: 'error', error: { code: 'hard_delete_records_failed', message: 'boom' } }
                ])
            )
        );

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).toContain('boom');
    });

    it('returns an Err for a non-ok HTTP status without treating the body as NDJSON', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'unauthorized' } }), { status: 401 })));

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).toContain('unauthorized');
    });

    it('returns an Err when the response body is empty', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 200 })));

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).toContain('stream ended without a terminal line');
    });

    it('returns an Err when the stream ends without a terminal done/error line', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(
                ndjsonResponse([
                    { status: 'in_progress', deleted: 3, page: 1 },
                    { status: 'in_progress', deleted: 6, page: 2 }
                ])
            )
        );

        const client = new PersistClient({ secretKey: 'secret' });
        const res = await call(client);

        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).toContain('stream ended without a terminal line');
    });
});

describe('PersistClient sync conflict lock', () => {
    const lock = { environmentId: 1, scriptType: 'sync' as const, syncId: 'sync-1', taskId: 'task-1' };
    const jsonResponse = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
    const sentBody = (fetchMock: ReturnType<typeof vi.fn>, call: number) =>
        JSON.parse(fetchMock.mock.calls[call]?.[1]?.body as string) as Record<string, unknown>;

    it('sends the task holding the lock', async () => {
        const fetchMock = vi.fn().mockResolvedValue(jsonResponse(204));
        vi.stubGlobal('fetch', fetchMock);

        const res = await new PersistClient({ secretKey: 'secret' }).putSyncConflict({ ...lock, ttlMs: 1000 });

        expect(res.isOk()).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(sentBody(fetchMock, 0)).toMatchObject({ taskId: 'task-1' });
    });

    it('resends without taskId when an older persist rejects it, then stops sending it', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(jsonResponse(400, { error: { code: 'invalid_request' } }))
            .mockResolvedValueOnce(jsonResponse(204))
            .mockResolvedValueOnce(jsonResponse(204));
        vi.stubGlobal('fetch', fetchMock);
        const client = new PersistClient({ secretKey: 'secret' });

        expect((await client.putSyncConflict({ ...lock, ttlMs: 1000 })).isOk()).toBe(true);
        expect((await client.deleteSyncConflict(lock)).isOk()).toBe(true);

        expect(fetchMock).toHaveBeenCalledTimes(3);
        expect(sentBody(fetchMock, 1)).not.toHaveProperty('taskId');
        expect(sentBody(fetchMock, 2)).not.toHaveProperty('taskId');
    });

    it('recognises a lock already held by the same task', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(409, { error: { code: 'sync_conflict_same_task' } })));

        const res = await new PersistClient({ secretKey: 'secret' }).putSyncConflict({ ...lock, ttlMs: 1000 });

        expect(res.isErr() && res.error.message).toBe('Sync conflict lock held by the same task');
    });

    it('recognises a lost lock on refresh', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(409, { error: { code: 'sync_conflict_lock_lost' } })));

        const res = await new PersistClient({ secretKey: 'secret' }).putSyncConflict({ ...lock, refresh: true, ttlMs: 1000 });

        expect(res.isErr() && res.error.message).toBe('Sync conflict lock lost');
    });

    it('does not resend on a conflict', async () => {
        const fetchMock = vi.fn().mockResolvedValue(jsonResponse(409, { error: { code: 'sync_conflict' } }));
        vi.stubGlobal('fetch', fetchMock);

        const res = await new PersistClient({ secretKey: 'secret' }).putSyncConflict({ ...lock, ttlMs: 1000 });

        expect(res.isErr() && res.error.message).toBe('Conflicting sync detected');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('sends taskId again once the fallback has expired', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(jsonResponse(400, { error: { code: 'invalid_request' } }))
            .mockResolvedValueOnce(jsonResponse(204))
            .mockResolvedValueOnce(jsonResponse(204));
        vi.stubGlobal('fetch', fetchMock);
        const client = new PersistClient({ secretKey: 'secret' });

        try {
            // Past any fallback window an earlier test opened: the fallback is process-wide
            vi.advanceTimersByTime(5 * 60 * 1000 + 1);
            await client.putSyncConflict({ ...lock, ttlMs: 1000 });
            expect(sentBody(fetchMock, 1)).not.toHaveProperty('taskId');
            vi.advanceTimersByTime(5 * 60 * 1000 + 1);
            await client.putSyncConflict({ ...lock, ttlMs: 1000 });

            expect(sentBody(fetchMock, 2)).toMatchObject({ taskId: 'task-1' });
        } finally {
            vi.useRealTimers();
        }
    });

    it('gives back a lock taken again on refresh if the run was released meanwhile', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(jsonResponse(409, { error: { code: 'sync_conflict_lock_lost' } }))
            .mockResolvedValueOnce(jsonResponse(204))
            .mockResolvedValueOnce(jsonResponse(204));
        vi.stubGlobal('fetch', fetchMock);
        // Not released when the refresh fails, released once the lock is taken again
        const isReleased = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);

        const res = await new PersistClient({ secretKey: 'secret' }).refreshSyncConflict({ ...lock, ttlMs: 1000, isReleased });

        expect(res.isOk()).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(3);
        expect((fetchMock.mock.calls[2]?.[1] as RequestInit | undefined)?.method).toBe('DELETE');
        expect(sentBody(fetchMock, 2)).toMatchObject({ syncId: 'sync-1', taskId: 'task-1' });
    });
});
