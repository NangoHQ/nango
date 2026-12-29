import { randomUUID } from 'node:crypto';

import tracer from 'dd-trace';
import * as z from 'zod/v4';

import db from '@nangohq/database';
import { logContextGetter } from '@nangohq/logs';
import { records, format as recordsFormatter } from '@nangohq/records';
import { agentSessionResultModel, pubsub } from '@nangohq/shared';
import { Err, metrics, Ok, report, useLambdaKeepWarm } from '@nangohq/utils';

import { envs } from '../env.js';
import { getAgentSession } from './agentSession.service.js';
import { measureAgentSessionStoredResult } from './agentSessionAnalytics.service.js';
import { describeResult, exampleQuery } from './agentSessionResultShape.js';

import type { AgentSession, AgentSessionMetaTools, AgentSessionResolvedConnection, DBPlan, MessageMeta } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { Span } from 'dd-trace';

// Stored results can each be megabytes, so batches stay small to keep every delete transaction short.
const DELETE_BATCH_SIZE = 100;
const ENDED_SESSION_DELETE_BUDGET_MS = 60 * 1000;

export interface StoredResultRef {
    integrationId: string;
    recordId: string;
    /** Carried in the id so a nango_query_result call can report them without reading the result. Absent from ids issued before they were added. */
    sizes?: StoredResultSizes;
}

export interface StoredResultSizes {
    fullSizeBytes: number;
    /** The envelope the agent got in place of the result, less its id, which cannot count itself. */
    returnedSizeBytes: number;
}

export interface FullToolResult {
    /** Absent when the result is not stored. */
    result_id?: string;
    truncated: false;
    data: unknown;
    notice?: string;
}

export interface TruncatedToolResult {
    result_id: string;
    truncated: true;
    bytes: number;
    shape: string;
    sample: unknown;
    hint: string;
}

export type ToolResultForAgent = FullToolResult | TruncatedToolResult;

export type StoredResult = { kind: 'stored'; result: ToolResultForAgent } | { kind: 'over_stored_limit' };

export interface ResultToStore {
    environmentId: number;
    plan: DBPlan | null;
    session: AgentSession;
    connection: AgentSessionResolvedConnection;
    toolName: string;
    data: unknown;
    /** The tool run's log operation, where a result that cannot be stored is reported. */
    logOperationId: string | undefined;
    /** Skips the inline limit, for a result the agent asked for and must get whole. */
    returnInFull?: boolean;
}

/**
 * What the agent gets back for a tool result, or null when the session has no nango_query_result
 * and the caller returns the result unchanged. A result over what can be stored is returned in full
 * with a notice.
 */
export async function toolResultForAgent(params: ResultToStore): Promise<ToolResultForAgent | null> {
    if (!params.session.metaTools.nangoQueryResult) {
        return null;
    }

    const stored = await storeResult(params);
    if (stored.kind === 'stored') {
        return stored.result;
    }

    const limit = formatMegabytes(envs.AGENT_SESSION_RESULT_STORED_MAX_BYTES);
    warnOnToolRun(params, `The result is over the ${limit} that can be stored, so nango_query_result cannot read it`, {
        bytes: Buffer.byteLength(JSON.stringify(params.data ?? null), 'utf8')
    });
    return { truncated: false, data: params.data, notice: `This result is over the ${limit} that can be stored, so it is returned in full.` };
}

/**
 * Stores a tool result under the session's model and returns its envelope. A result that fits inline
 * is returned with its id right away and stored in the background, since the agent already has it in
 * full. A larger one is stored first, then replaced by its shape and a sample unless the caller
 * asks for it in full. The tool already ran, so a result that fails to store is still returned in
 * full rather than as an error the agent would read as "retry the tool". Each caller decides what to
 * return for one over the stored limit.
 */
export async function storeResult(params: ResultToStore): Promise<StoredResult> {
    const { data } = params;
    const bytes = Buffer.byteLength(JSON.stringify(data ?? null), 'utf8');
    metrics.distribution(metrics.Types.AGENT_SESSION_RESULT_SIZE_BYTES, bytes);
    if (bytes > envs.AGENT_SESSION_RESULT_STORED_MAX_BYTES) {
        metrics.increment(metrics.Types.AGENT_SESSION_RESULTS_STORED, 1, { outcome: 'over_limit' });
        measureAgentSessionStoredResult({ isTruncated: false, fullSizeBytes: bytes });
        return { kind: 'over_stored_limit' };
    }

    const { integrationId } = params.connection;
    const recordId = randomUUID();

    const fitsInline = bytes <= envs.AGENT_SESSION_RESULT_INLINE_MAX_BYTES;
    if (fitsInline || params.returnInFull) {
        const envelope = { truncated: false as const, data };
        const resultId = encodeResultId({ integrationId, recordId, sizes: { fullSizeBytes: bytes, returnedSizeBytes: byteLength(envelope) } });
        const storing = tracedStore({ ...params, recordId, bytes, isTruncated: false });
        // A large result takes longer to store, so its id is only returned once it can be read.
        if (!fitsInline && (await storing).isErr()) {
            measureAgentSessionStoredResult({ isTruncated: false, fullSizeBytes: bytes });
            return { kind: 'stored', result: envelope };
        }
        measureAgentSessionStoredResult({ resultId, isTruncated: false, fullSizeBytes: bytes });
        return { kind: 'stored', result: { result_id: resultId, ...envelope } };
    }

    const { shape, sample } = describeResult(data);
    const envelope = { truncated: true as const, bytes, shape, sample, hint: storedResultHint(params.session.metaTools, exampleQuery(data)) };
    const returnedSizeBytes = byteLength(envelope);
    const resultId = encodeResultId({ integrationId, recordId, sizes: { fullSizeBytes: bytes, returnedSizeBytes } });

    const stored = await tracedStore({ ...params, recordId, bytes, isTruncated: true });
    if (stored.isErr()) {
        measureAgentSessionStoredResult({ isTruncated: false, fullSizeBytes: bytes });
        return { kind: 'stored', result: { truncated: false, data } };
    }

    void warmQueryLambda(params);

    infoOnToolRun(params, `Stored the full ${formatBytes(bytes)} result and returned ${formatBytes(returnedSizeBytes)} to the agent`, {
        bytes,
        returnedBytes: returnedSizeBytes
    });
    measureAgentSessionStoredResult({ resultId, isTruncated: true, fullSizeBytes: bytes });
    return { kind: 'stored', result: { result_id: resultId, ...envelope } };
}

/** Read from the primary, since the agent can query a result right after it is stored. */
export async function storedResultExists({
    session,
    connection,
    recordId,
    plan
}: {
    session: Pick<AgentSession, 'id'>;
    connection: AgentSessionResolvedConnection;
    recordId: string;
    plan: DBPlan | null;
}): Promise<Result<boolean>> {
    const found = await records.getRecords({
        connectionId: connection.internalConnectionId,
        model: agentSessionResultModel(session.id),
        externalIds: [recordId],
        limit: 1,
        metadataOnly: true,
        readFromPrimary: true,
        plan
    });
    if (found.isErr()) {
        return Err(found.error);
    }
    return Ok(found.value.records.length > 0);
}

/**
 * Sessions have no cap on what they store, so results are deleted in batches that each commit on their own.
 * Returns `done: false` when the deadline stops it before everything is gone.
 */
export async function deleteSessionResults(
    session: Pick<AgentSession, 'id' | 'environmentId' | 'resolvedConnections'>,
    { deadline }: { deadline: Date }
): Promise<Result<{ done: boolean }>> {
    const model = agentSessionResultModel(session.id);

    for (const connection of Object.values(session.resolvedConnections)) {
        // Checked first because deleting routes the model, and routing records a store for every dataset it sees.
        const counts = await records.getCountsByModel({ connectionId: connection.internalConnectionId, environmentId: session.environmentId, models: [model] });
        if (counts.isErr()) {
            return Err(counts.error);
        }
        if (!counts.value[model]) {
            continue;
        }

        while (true) {
            if (Date.now() >= deadline.getTime()) {
                return Ok({ done: false });
            }

            const deleted = await records.deleteRecords({
                connectionId: connection.internalConnectionId,
                environmentId: session.environmentId,
                model,
                mode: 'hard',
                limit: DELETE_BATCH_SIZE,
                batchSize: DELETE_BATCH_SIZE,
                plan: null
            });
            if (deleted.isErr()) {
                return Err(deleted.error);
            }
            if (deleted.value.count < DELETE_BATCH_SIZE) {
                break;
            }
        }
    }

    return Ok({ done: true });
}

/** Opaque to the agent. The connection is resolved through the calling session, so an id from another session finds nothing. */
export function encodeResultId({ integrationId, recordId, sizes }: StoredResultRef): string {
    const parts = sizes ? [integrationId, recordId, sizes.fullSizeBytes, sizes.returnedSizeBytes] : [integrationId, recordId];
    return Buffer.from(JSON.stringify(parts), 'utf8').toString('base64url');
}

const resultIdSchema = z.union([z.tuple([z.string(), z.uuid()]), z.tuple([z.string(), z.uuid(), z.int().nonnegative(), z.int().nonnegative()])]);

export function decodeResultId(resultId: string): StoredResultRef | null {
    try {
        const parsed = JSON.parse(Buffer.from(resultId, 'base64url').toString('utf8')) as unknown;
        const ref = resultIdSchema.safeParse(parsed);
        if (ref.success) {
            const [integrationId, recordId, fullSizeBytes, returnedSizeBytes] = ref.data;
            return {
                integrationId,
                recordId,
                ...(fullSizeBytes === undefined || returnedSizeBytes === undefined ? {} : { sizes: { fullSizeBytes, returnedSizeBytes } })
            };
        }
    } catch {
        // not an id we issued
    }
    return null;
}

/**
 * A truncated result is usually followed by a nango_query_result call, and query code runs on a Lambda
 * tenant of its own session, so that tenant is warmed now to hide its cold start.
 */
async function warmQueryLambda({ plan, session, environmentId }: ResultToStore): Promise<void> {
    if (!useLambdaKeepWarm || !plan?.lambda_tenant_isolation || plan.function_runtime !== 'lambda') {
        return;
    }
    const res = await pubsub.publisher
        .publish({
            subject: 'lambda_keep_warm',
            type: 'lambda_keep_warm.invoke',
            payload: { accountId: plan.account_id, environmentId, provisionedConcurrency: 1, agentSessionId: session.id }
        })
        .catch((err: unknown): Result<void> => Err(err));
    if (res.isErr()) {
        report(new Error('lambda_keep_warm_publish_failed', { cause: res.error }), { environmentId, agentSessionId: session.id });
    }
}

/** Never rejects: a failure is tagged on the span and reported on the tool run's log operation. */
async function tracedStore(params: ResultToStore & { recordId: string; bytes: number; isTruncated: boolean }): Promise<Result<void>> {
    const { session, toolName, bytes, isTruncated } = params;
    return await tracer.trace<Promise<Result<void>>>('server.agentSession.storeResult', async (span: Span) => {
        span.setTag('nango.agentSessionId', session.id).setTag('nango.actionName', toolName).setTag('nango.resultBytes', bytes);
        const count = (outcome: 'failed' | 'session_ended' | 'truncated' | 'inline') => {
            metrics.increment(metrics.Types.AGENT_SESSION_RESULTS_STORED, 1, { outcome });
        };

        const result = await insertResult(params).catch((err: unknown): Result<void> => Err(err));
        if (result.isErr()) {
            count('failed');
            span.setTag('error', result.error);
            warnOnToolRun(params, 'Could not store the result, so nango_query_result cannot read it', { error: result.error });
            return result;
        }

        const ended = await deleteIfSessionEnded(params);
        if (ended.isOk() && ended.value) {
            count('session_ended');
            span.setTag('nango.sessionEnded', true);
            return Err(new Error('agent_session_ended'));
        }

        count(isTruncated ? 'truncated' : 'inline');
        if (ended.isErr()) {
            span.setTag('error', ended.error);
            return Err(ended.error);
        }
        return result;
    });
}

/**
 * A tool call can outlast its session, so its result may be stored after the session's data was deleted.
 * Checking after the write closes that gap: a session that ends later is cleaned up after this result exists.
 */
async function deleteIfSessionEnded({
    session,
    environmentId,
    connection
}: {
    session: AgentSession;
    environmentId: number;
    connection: AgentSessionResolvedConnection;
}): Promise<Result<boolean>> {
    try {
        const current = await getAgentSession(db.knex, { id: session.id, accountId: session.accountId, environmentId });
        if (current.isOk() && current.value.endedAt === null) {
            return Ok(false);
        }

        const deleted = await deleteSessionResults(
            { id: session.id, environmentId, resolvedConnections: { [connection.integrationId]: connection } },
            { deadline: new Date(Date.now() + ENDED_SESSION_DELETE_BUDGET_MS) }
        );
        if (deleted.isErr()) {
            return Err(deleted.error);
        }
        return Ok(true);
    } catch (err) {
        return Err(new Error('failed_to_check_session_ended', { cause: err }));
    }
}

async function insertResult({
    environmentId,
    plan,
    session,
    connection,
    toolName,
    data,
    recordId
}: ResultToStore & { recordId: string }): Promise<Result<void>> {
    const model = agentSessionResultModel(session.id);

    const formatted = recordsFormatter.formatRecords({
        data: [{ id: recordId, tool: toolName, storedAt: new Date().toISOString(), data: (data ?? null) as never }],
        connectionId: connection.internalConnectionId,
        model,
        syncJobId: 0
    });
    if (formatted.isErr()) {
        return Err(formatted.error);
    }

    const upserted = await records.upsert({ records: formatted.value, connectionId: connection.internalConnectionId, environmentId, model, plan });
    if (upserted.isErr()) {
        return Err(upserted.error);
    }

    return Ok(undefined);
}

function warnOnToolRun(params: ResultToStore, message: string, meta: MessageMeta): void {
    logOnToolRun(params, 'warn', message, meta);
}

function infoOnToolRun(params: ResultToStore, message: string, meta: MessageMeta): void {
    logOnToolRun(params, 'info', message, meta);
}

/** Best effort, and never throws: a result can be stored in the background, where nothing awaits it. */
function logOnToolRun({ logOperationId, session }: ResultToStore, level: 'info' | 'warn', message: string, meta: MessageMeta): void {
    if (!logOperationId) {
        return;
    }
    try {
        logContextGetter
            .get({ id: logOperationId, accountId: session.accountId })
            [level](message, meta)
            .catch(() => undefined);
    } catch {
        // the tool run already returned its result
    }
}

export function formatMegabytes(bytes: number): string {
    return `${Number((bytes / (1024 * 1024)).toFixed(2))} MB`;
}

/**
 * Sent with every truncated result, so it stays short. The session instructions say the same at more length.
 */
function storedResultHint({ nangoExecute }: AgentSessionMetaTools, example: string | null): string {
    return [
        'The result is too large to return in full. `shape` outlines it as TypeScript and `sample` shows the first items with long strings clipped.',
        `Call nango_query_result${nangoExecute ? ' directly, not through nango_execute,' : ''} with a goal, an intent, this result_id exactly as given, and JavaScript that returns only what you need from \`result\`, the value \`shape\` describes${example ? `, such as \`${example}\`` : ''}.`,
        'What the code returns comes back in full, up to 2 MB, so get everything the task needs in one query and return only that, instead of reading the result back in parts.',
        'The result_id works for the rest of the session, so to get something else from it later, query it again instead of calling the tool again, even with a smaller page.'
    ].join(' ');
}

function byteLength(value: unknown): number {
    return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

function formatBytes(bytes: number): string {
    return bytes < 1024 * 1024 ? `${Number((bytes / 1024).toFixed(1))} KB` : formatMegabytes(bytes);
}
