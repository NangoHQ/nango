import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Err, Ok } from '@nangohq/utils';

import { envs } from '../env.js';
import { decodeResultId, deleteSessionResults, encodeResultId, formatMegabytes, storeResult, toolResultForAgent } from './agentSessionResults.service.js';

import type * as sharedModule from '@nangohq/shared';
import type { AgentSession, AgentSessionResolvedConnection, DBPlan } from '@nangohq/types';
import type * as utilsModule from '@nangohq/utils';

const mocks = vi.hoisted(() => ({
    upsert: vi.fn(),
    getCountsByModel: vi.fn(),
    deleteRecords: vi.fn(),
    getAgentSession: vi.fn(),
    setTag: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    getLog: vi.fn(),
    measure: vi.fn(),
    publish: vi.fn()
}));

vi.mock('@nangohq/utils', async (importOriginal) => ({ ...(await importOriginal<typeof utilsModule>()), useLambdaKeepWarm: true }));

vi.mock('@nangohq/shared', async (importOriginal) => ({
    ...(await importOriginal<typeof sharedModule>()),
    pubsub: { publisher: { publish: mocks.publish } }
}));

vi.mock('./agentSessionAnalytics.service.js', () => ({ measureAgentSessionStoredResult: mocks.measure }));

vi.mock('@nangohq/logs', () => ({
    logContextGetter: { get: mocks.getLog }
}));

vi.mock('dd-trace', () => {
    const span = {
        setTag(...args: unknown[]) {
            mocks.setTag(...args);
            return span;
        }
    };
    return { default: { trace: (_name: string, fn: (s: typeof span) => unknown) => fn(span), dogstatsd: { increment: vi.fn(), distribution: vi.fn() } } };
});

vi.mock('./agentSession.service.js', () => ({ getAgentSession: mocks.getAgentSession }));

vi.mock('@nangohq/records', () => ({
    records: { upsert: mocks.upsert, getCountsByModel: mocks.getCountsByModel, deleteRecords: mocks.deleteRecords },
    format: { formatRecords: ({ data }: { data: unknown[] }) => Ok(data) }
}));

const MODEL = '_nango_agent_session_session-1';

const CONNECTION: AgentSessionResolvedConnection = {
    integrationId: 'gmail',
    provider: 'google-mail',
    connectionId: 'gmail-acme',
    internalConnectionId: 10,
    configId: 20
};

const SESSION = {
    id: 'session-1',
    accountId: 7,
    endedAt: null,
    metaTools: { nangoToolSearch: true, nangoExecute: true, nangoProxy: false, nangoCreateConnection: { enabled: false, tags: {} }, nangoQueryResult: true },
    resolvedConnections: { gmail: CONNECTION }
} as unknown as AgentSession;

const SMALL = { emails: [{ id: 'msg_1', subject: 'hi' }] };
const LARGE = { emails: Array.from({ length: 50 }, (_, i) => ({ id: `msg_${i}`, body: 'x'.repeat(500) })) };
const HUGE = { text: 'a'.repeat(envs.AGENT_SESSION_RESULT_STORED_MAX_BYTES) };

async function resultFor(data: unknown, session: AgentSession = SESSION): Promise<Record<string, unknown> | null> {
    return (await toolResultForAgent({
        environmentId: 1,
        plan: null,
        session,
        connection: CONNECTION,
        toolName: 'list_emails',
        data,
        logOperationId: 'op-1'
    })) as Record<string, unknown> | null;
}

function storedRecordId(): string | undefined {
    const [[{ records: storedRecords }]] = mocks.upsert.mock.calls as [[{ records: { id: string }[] }]];
    return storedRecords[0]?.id;
}

beforeEach(() => {
    mocks.upsert.mockReset().mockResolvedValue(Ok({ addedKeys: [], updatedKeys: [], deletedKeys: [], nonUniqueKeys: [] }));
    mocks.setTag.mockReset();
    mocks.getCountsByModel.mockReset();
    mocks.deleteRecords.mockReset();
    mocks.getAgentSession.mockReset().mockResolvedValue(Ok(SESSION));
    mocks.warn.mockReset().mockResolvedValue(true);
    mocks.info.mockReset().mockResolvedValue(true);
    mocks.getLog.mockReset().mockReturnValue({ warn: mocks.warn, info: mocks.info });
    mocks.measure.mockReset();
    mocks.publish.mockReset().mockResolvedValue(Ok(undefined));
});

describe('storeResult measurement', () => {
    it('measures a small result as stored in full', async () => {
        const result = await resultFor(SMALL);

        expect(mocks.measure).toHaveBeenCalledWith({
            resultId: result?.['result_id'],
            isTruncated: false,
            fullSizeBytes: Buffer.byteLength(JSON.stringify(SMALL))
        });
        expect(mocks.info).not.toHaveBeenCalled();
    });

    it('measures a large result as truncated and logs what the agent got in its place', async () => {
        const result = await resultFor(LARGE);
        const { result_id: _, ...envelope } = result!;
        const fullSizeBytes = Buffer.byteLength(JSON.stringify(LARGE));

        expect(mocks.measure).toHaveBeenCalledWith({ resultId: result?.['result_id'], isTruncated: true, fullSizeBytes });
        expect(mocks.info).toHaveBeenCalledWith(expect.stringMatching(/^Stored the full .+ result and returned .+ to the agent$/), {
            bytes: fullSizeBytes,
            returnedBytes: Buffer.byteLength(JSON.stringify(envelope))
        });
    });

    it('measures a large result that failed to store as returned in full, with no id', async () => {
        mocks.upsert.mockResolvedValue(Err(new Error('db down')));

        await resultFor(LARGE);

        expect(mocks.measure).toHaveBeenCalledWith({ isTruncated: false, fullSizeBytes: Buffer.byteLength(JSON.stringify(LARGE)) });
    });

    it('measures a result over the stored limit with no id', async () => {
        await resultFor(HUGE);

        expect(mocks.measure).toHaveBeenCalledWith({ isTruncated: false, fullSizeBytes: Buffer.byteLength(JSON.stringify(HUGE)) });
    });
});

describe('toolResultForAgent', () => {
    it.each([
        ['off', false],
        ['absent, as on a session created before it', undefined]
    ])('returns null and stores nothing when nango_query_result is %s', async (_, nangoQueryResult) => {
        const session = { ...SESSION, metaTools: { ...SESSION.metaTools, nangoQueryResult } } as AgentSession;

        await expect(resultFor(LARGE, session)).resolves.toBeNull();
        expect(mocks.upsert).not.toHaveBeenCalled();
    });

    it('returns a small result in full with the id it is stored under', async () => {
        const result = await resultFor(SMALL);

        expect(result).toEqual({ result_id: expect.any(String), truncated: false, data: SMALL });
        await vi.waitFor(() => expect(mocks.upsert).toHaveBeenCalled());
        expect(mocks.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                connectionId: 10,
                environmentId: 1,
                model: MODEL,
                records: [expect.objectContaining({ tool: 'list_emails', data: SMALL })]
            })
        );
        expect(decodeResultId(result?.['result_id'] as string)).toEqual({
            integrationId: 'gmail',
            recordId: storedRecordId(),
            sizes: {
                fullSizeBytes: Buffer.byteLength(JSON.stringify(SMALL)),
                returnedSizeBytes: Buffer.byteLength(JSON.stringify({ truncated: false, data: SMALL }))
            }
        });
    });

    it.each([
        ['at the inline limit in full', 0, false],
        ['one byte over it truncated', 1, true]
    ])('returns a result %s', async (_, extra, truncated) => {
        const data = { text: 'a'.repeat(envs.AGENT_SESSION_RESULT_INLINE_MAX_BYTES - '{"text":""}'.length + extra) };

        await expect(resultFor(data)).resolves.toMatchObject({ truncated });
    });

    it('returns a small result before it is stored', async () => {
        mocks.upsert.mockReturnValue(new Promise(() => {}));

        await expect(resultFor(SMALL)).resolves.toMatchObject({ truncated: false, data: SMALL });
    });

    it('reports a small result that fails to store on the tool run, and still returns its id', async () => {
        const error = new Error('records down');
        mocks.upsert.mockResolvedValue(Err(error));

        await expect(resultFor(SMALL)).resolves.toMatchObject({ result_id: expect.any(String), truncated: false, data: SMALL });
        await vi.waitFor(() => expect(mocks.warn).toHaveBeenCalledWith(expect.stringContaining('Could not store the result'), { error }));
        expect(mocks.getLog).toHaveBeenCalledWith({ id: 'op-1', accountId: 7 });
        expect(mocks.setTag).toHaveBeenCalledWith('error', error);
    });

    it('stores a large result first and returns its shape and a sample in place of the data', async () => {
        const result = await resultFor(LARGE);

        expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ model: MODEL, records: [expect.objectContaining({ data: LARGE })] }));
        expect(decodeResultId(result?.['result_id'] as string)).toMatchObject({ integrationId: 'gmail', recordId: storedRecordId() });
        expect(result).toMatchObject({
            truncated: true,
            bytes: Buffer.byteLength(JSON.stringify(LARGE)),
            shape: expect.stringContaining('emails: {'),
            sample: { emails: [expect.anything(), expect.anything(), '… 48 more items'] },
            hint: expect.stringContaining('nango_query_result')
        });
        expect(result).not.toHaveProperty('data');
        expect(mocks.getAgentSession).toHaveBeenCalledWith(expect.anything(), { id: 'session-1', accountId: 7, environmentId: 1 });
        expect(mocks.deleteRecords).not.toHaveBeenCalled();
    });

    it('says in the hint to call nango_query_result directly only when the session has nango_execute', async () => {
        const withExecute = await resultFor(LARGE);
        const withoutExecute = await resultFor(LARGE, { ...SESSION, metaTools: { ...SESSION.metaTools, nangoExecute: false } });

        expect(withExecute?.['hint']).toContain('not through nango_execute');
        expect(withExecute?.['hint']).toContain('works for the rest of the session');
        expect(withExecute?.['hint']).toContain('get everything the task needs in one query');
        expect(withExecute?.['hint']).toContain('such as `return result.emails.slice(0, 20)`');
        expect(withoutExecute).toMatchObject({ truncated: true, hint: expect.stringContaining('Call nango_query_result with') });
        expect(withoutExecute?.['hint']).not.toContain('nango_execute');
    });

    it('deletes what it stored and returns the result in full when the session ended while the tool ran', async () => {
        mocks.getAgentSession.mockResolvedValue(Ok({ ...SESSION, endedAt: new Date() }));
        mocks.getCountsByModel.mockResolvedValue(Ok({ [MODEL]: { count: 1 } }));
        mocks.deleteRecords.mockResolvedValue(Ok({ count: 1, lastCursor: null }));

        await expect(resultFor(LARGE)).resolves.toEqual({ truncated: false, data: LARGE });
        expect(mocks.upsert).toHaveBeenCalled();
        expect(mocks.deleteRecords).toHaveBeenCalledWith(expect.objectContaining({ connectionId: 10, environmentId: 1, model: MODEL, mode: 'hard' }));
        expect(mocks.warn).not.toHaveBeenCalled();
    });

    it('returns the result in full and tags the span with the error when checking the session throws', async () => {
        mocks.getAgentSession.mockRejectedValue(new Error('db down'));

        await expect(resultFor(LARGE)).resolves.toEqual({ truncated: false, data: LARGE });
        expect(mocks.setTag).toHaveBeenCalledWith('error', expect.objectContaining({ message: 'failed_to_check_session_ended' }));
    });

    it.each([
        ['returns', (error: Error) => mocks.upsert.mockResolvedValue(Err(error))],
        ['throws', (error: Error) => mocks.upsert.mockRejectedValue(error)]
    ])('returns a large result in full with no id and reports it on the tool run when storing %s, since the tool already ran', async (_, fail) => {
        const error = new Error('records down');
        fail(error);

        await expect(resultFor(LARGE)).resolves.toEqual({ truncated: false, data: LARGE });
        expect(mocks.warn).toHaveBeenCalledWith(expect.stringContaining('Could not store the result'), { error });
        expect(mocks.setTag).toHaveBeenCalledWith('error', error);
    });

    it('returns a result over what can be stored in full with a notice, and reports it on the tool run', async () => {
        await expect(resultFor(HUGE)).resolves.toEqual({
            truncated: false,
            data: HUGE,
            notice: expect.stringContaining(formatMegabytes(envs.AGENT_SESSION_RESULT_STORED_MAX_BYTES))
        });
        expect(mocks.upsert).not.toHaveBeenCalled();
        expect(mocks.warn).toHaveBeenCalledWith(expect.stringContaining('over the'), { bytes: expect.any(Number) });
    });

    it('still returns the result when reporting a failed store on the tool run throws', async () => {
        mocks.upsert.mockResolvedValue(Err(new Error('records down')));
        mocks.getLog.mockImplementation(() => {
            throw new Error('logs down');
        });

        await expect(resultFor(LARGE)).resolves.toEqual({ truncated: false, data: LARGE });
    });

    it('reports nothing when the tool run has no log operation', async () => {
        mocks.upsert.mockResolvedValue(Err(new Error('records down')));

        await toolResultForAgent({
            environmentId: 1,
            plan: null,
            session: SESSION,
            connection: CONNECTION,
            toolName: 'list_emails',
            data: LARGE,
            logOperationId: undefined
        });

        expect(mocks.getLog).not.toHaveBeenCalled();
    });
});

describe('storeResult', () => {
    const ISOLATED_LAMBDA_PLAN = { account_id: 7, lambda_tenant_isolation: true, function_runtime: 'lambda' } as DBPlan;

    const store = async (data: unknown, plan: DBPlan | null = null) =>
        await storeResult({ environmentId: 1, plan, session: SESSION, connection: CONNECTION, toolName: 'nango_proxy', data, logOperationId: 'op-1' });

    it('stores a result under the tool that returned it', async () => {
        await expect(store(LARGE)).resolves.toMatchObject({ kind: 'stored', result: { truncated: true } });
        expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ records: [expect.objectContaining({ tool: 'nango_proxy' })] }));
    });

    it('returns a large result in full when the caller asks for it, once it is stored', async () => {
        const stored = await storeResult({
            environmentId: 1,
            plan: ISOLATED_LAMBDA_PLAN,
            session: SESSION,
            connection: CONNECTION,
            toolName: 'nango_query_result',
            data: LARGE,
            logOperationId: 'op-1',
            returnInFull: true
        });

        expect(stored).toEqual({ kind: 'stored', result: { result_id: expect.any(String), truncated: false, data: LARGE } });
        expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ records: [expect.objectContaining({ data: LARGE })] }));
        expect(mocks.measure).toHaveBeenCalledWith(expect.objectContaining({ isTruncated: false }));
        expect(mocks.publish).not.toHaveBeenCalled();
    });

    it('still rejects a result over the stored limit when the caller asks for it in full', async () => {
        await expect(
            storeResult({
                environmentId: 1,
                plan: null,
                session: SESSION,
                connection: CONNECTION,
                toolName: 'nango_query_result',
                data: HUGE,
                logOperationId: 'op-1',
                returnInFull: true
            })
        ).resolves.toEqual({ kind: 'over_stored_limit' });
    });

    it('says when a result is over what can be stored, so the caller picks what to return', async () => {
        await expect(store(HUGE)).resolves.toEqual({ kind: 'over_stored_limit' });
        expect(mocks.upsert).not.toHaveBeenCalled();
        expect(mocks.warn).not.toHaveBeenCalled();
    });

    it('warms the session Lambda tenant when it truncates a result, since a query usually follows', async () => {
        await store(LARGE, ISOLATED_LAMBDA_PLAN);

        expect(mocks.publish).toHaveBeenCalledWith({
            subject: 'lambda_keep_warm',
            type: 'lambda_keep_warm.invoke',
            payload: { accountId: 7, environmentId: 1, provisionedConcurrency: 1, agentSessionId: 'session-1' }
        });
    });

    it.each([
        ['a result returned in full', SMALL, ISOLATED_LAMBDA_PLAN],
        ['a plan without tenant isolation', LARGE, { ...ISOLATED_LAMBDA_PLAN, lambda_tenant_isolation: false }],
        ['a plan that runs functions on the runner', LARGE, { ...ISOLATED_LAMBDA_PLAN, function_runtime: 'runner' }]
    ])('does not warm a Lambda for %s', async (_, data, plan) => {
        await store(data, plan as DBPlan);

        expect(mocks.publish).not.toHaveBeenCalled();
    });

    it('still returns the result when warming fails', async () => {
        mocks.publish.mockRejectedValue(new Error('pubsub down'));

        await expect(store(LARGE, ISOLATED_LAMBDA_PLAN)).resolves.toMatchObject({ kind: 'stored', result: { truncated: true } });
    });
});

describe('deleteSessionResults', () => {
    const OTHER_CONNECTION: AgentSessionResolvedConnection = { ...CONNECTION, integrationId: 'slack', provider: 'slack', internalConnectionId: 11 };
    const session = { id: 'session-1', environmentId: 1, resolvedConnections: { gmail: CONNECTION, slack: OTHER_CONNECTION } };

    const later = () => new Date(Date.now() + 60_000);
    const batch = (count: number) => Ok({ count, lastCursor: null });

    it('deletes in batches on each connection that stored results until a batch comes back short', async () => {
        mocks.getCountsByModel.mockImplementation(({ connectionId }: { connectionId: number }) =>
            Promise.resolve(Ok(connectionId === CONNECTION.internalConnectionId ? { [MODEL]: { count: 150 } } : {}))
        );
        mocks.deleteRecords.mockResolvedValueOnce(batch(100)).mockResolvedValueOnce(batch(50));

        expect((await deleteSessionResults(session, { deadline: later() })).unwrap()).toEqual({ done: true });

        expect(mocks.getCountsByModel).toHaveBeenCalledTimes(2);
        expect(mocks.getCountsByModel).toHaveBeenNthCalledWith(1, { connectionId: 10, environmentId: 1, models: [MODEL] });
        expect(mocks.getCountsByModel).toHaveBeenNthCalledWith(2, { connectionId: 11, environmentId: 1, models: [MODEL] });
        expect(mocks.deleteRecords).toHaveBeenCalledTimes(2);
        expect(mocks.deleteRecords).toHaveBeenCalledWith({
            connectionId: 10,
            environmentId: 1,
            model: MODEL,
            mode: 'hard',
            limit: 100,
            batchSize: 100,
            plan: null
        });
    });

    it('stops at the deadline and reports it is not done', async () => {
        mocks.getCountsByModel.mockResolvedValue(Ok({ [MODEL]: { count: 1 } }));

        expect((await deleteSessionResults(session, { deadline: new Date(Date.now() - 1) })).unwrap()).toEqual({ done: false });
        expect(mocks.deleteRecords).not.toHaveBeenCalled();
    });

    it('returns the error when a delete fails', async () => {
        mocks.getCountsByModel.mockResolvedValue(Ok({ [MODEL]: { count: 1 } }));
        mocks.deleteRecords.mockResolvedValue(Err(new Error('boom')));

        expect((await deleteSessionResults(session, { deadline: later() })).isErr()).toBe(true);
    });
});

describe('formatMegabytes', () => {
    it.each([
        [2 * 1024 * 1024, '2 MB'],
        [2.5 * 1024 * 1024, '2.5 MB'],
        [512 * 1024, '0.5 MB']
    ])('formats %d bytes as %s', (bytes, expected) => {
        expect(formatMegabytes(bytes)).toBe(expected);
    });
});

describe('result ids', () => {
    it('round trip', () => {
        const ref = { integrationId: 'gmail', recordId: '6f1c2b0e-0000-4000-8000-000000000001', sizes: { fullSizeBytes: 5_000, returnedSizeBytes: 400 } };

        expect(decodeResultId(encodeResultId(ref))).toEqual(ref);
    });

    it('still decode an id issued before it carried sizes', () => {
        const ref = { integrationId: 'gmail', recordId: '6f1c2b0e-0000-4000-8000-000000000001' };

        expect(decodeResultId(encodeResultId(ref))).toEqual(ref);
    });

    it('carry the full size and what the agent got in its place', async () => {
        const result = await resultFor(LARGE);
        const { result_id: _, ...envelope } = result!;

        expect(decodeResultId(result?.['result_id'] as string)?.sizes).toEqual({
            fullSizeBytes: Buffer.byteLength(JSON.stringify(LARGE)),
            returnedSizeBytes: Buffer.byteLength(JSON.stringify(envelope))
        });
    });

    it.each([
        '',
        'not-base64!',
        Buffer.from('{"a":1}').toString('base64url'),
        Buffer.from('["only-one"]').toString('base64url'),
        Buffer.from('["gmail","not-a-uuid"]').toString('base64url'),
        Buffer.from('["gmail","6f1c2b0e-0000-4000-8000-000000000001",-1,2]').toString('base64url')
    ])('reject %j', (resultId) => {
        expect(decodeResultId(resultId)).toBeNull();
    });
});
