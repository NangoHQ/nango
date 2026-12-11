import { z } from 'zod';

import { getUserAgent } from '@nangohq/node';
import { getPersistAPIUrl } from '@nangohq/shared';
import { Err, Ok, stringifyError } from '@nangohq/utils';

import { logger } from '../logger.js';
import { runnerBearer } from '../runner-bearer.js';
import { httpFetch, httpStreamNDJson } from './http.js';

import type {
    Checkpoint,
    CursorOffset,
    DeleteHardAllRecordsSuccess,
    DeleteOutdatedRecordsSuccess,
    DeleteRecordsSuccess,
    GetAgentSessionResultSuccess,
    GetCheckpointSuccess,
    GetCursorSuccess,
    GetRecordsSuccess,
    GetTaskAbortSuccess,
    HasLockSuccess,
    MergingStrategy,
    NangoProps,
    PostRecordsSuccess,
    PutCheckpointSuccess,
    PutRecordsSuccess,
    ReleaseLockSuccess,
    RunnerTelemetry,
    TryAcquireLockSuccess
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';

const deleteOutdatedRecordsTerminalLineSchema = z.discriminatedUnion('status', [
    z.object({ status: z.literal('done'), deletedKeys: z.array(z.string()) }),
    z.object({ status: z.literal('error'), error: z.looseObject({ message: z.string() }) })
]);

const deleteHardAllRecordsTerminalLineSchema = z.discriminatedUnion('status', [
    z.object({ status: z.literal('done'), deletedCount: z.number(), hasMore: z.boolean() }),
    z.object({ status: z.literal('error'), error: z.looseObject({ message: z.string() }) })
]);

export const SYNC_CONFLICT_ERROR_MESSAGE = 'Conflicting sync detected';
// TODO: remove with withTaskIdFallback. When an older persist last rejected `taskId`
let persistRejectedTaskIdAt: number | null = null;
// Retry with taskId after this long, so an upgraded persist gets it again
const TASK_ID_FALLBACK_MS = 5 * 60 * 1000;
// Reported to jobs when another run holds the sync's conflict lock
export const SYNC_CONFLICT_ERROR_TYPE = 'sync_conflict';
// The lock is already held by the same task, e.g. a repeated delivery of it
export const SYNC_CONFLICT_SAME_TASK_ERROR_MESSAGE = 'Sync conflict lock held by the same task';
// A refresh found the lock expired or held by another task
export const SYNC_CONFLICT_LOCK_LOST_ERROR_MESSAGE = 'Sync conflict lock lost';

export class PersistClient {
    private baseUrl: string;
    private bearer: string;
    private userAgent: string;

    constructor(props: Pick<NangoProps, 'secretKey' | 'taskAuthToken'>) {
        this.bearer = runnerBearer(props);
        this.baseUrl = getPersistAPIUrl();
        this.userAgent = getUserAgent('sdk');
    }

    /**
     * @param data - Request payload. Serialized to JSON internally.
     * @param body - Pre-serialized JSON string. Takes precedence over `data` when provided,
     *   skipping serialization. Use when the caller needs the serialized form for other purposes
     *   (e.g. byte-counting) to avoid serializing twice.
     */
    private async fetch<R>({
        method,
        path,
        data,
        body: preSerializedBody,
        params,
        expectedStatuses
    }: {
        method: string;
        path: string;
        data?: unknown;
        body?: string;
        params?: Record<string, string | string[]>;
        // Statuses the caller handles itself, logged as warnings
        expectedStatuses?: number[];
    }): Promise<Result<R>> {
        if (path.length > 0 && !path.startsWith('/')) {
            return Err(new Error(`Path must start with a '/' character.`));
        }

        const searchParams = new URLSearchParams();
        if (params) {
            for (const [key, value] of Object.entries(params)) {
                if (Array.isArray(value)) {
                    for (const v of value) {
                        searchParams.append(key, v);
                    }
                } else {
                    searchParams.append(key, value);
                }
            }
        }
        const queryString = searchParams.toString();
        const url = queryString ? `${this.baseUrl}${path}?${queryString}` : `${this.baseUrl}${path}`;

        const body = preSerializedBody ?? (data ? JSON.stringify(data) : null);
        const response = await httpFetch(url, {
            method,
            ...(expectedStatuses ? { expectedStatuses } : {}),
            headers: {
                Authorization: `Bearer ${this.bearer}`,
                'Content-Type': 'application/json'
            },
            body,
            userAgent: this.userAgent
        });

        if (!response.ok) {
            const responseData = await response.text();
            if (expectedStatuses?.includes(response.status)) {
                logger.warning(`${method} ${path} failed: status=${response.status} response='${responseData}'`);
            } else {
                logger.error(`${method} ${path} failed: status=${response.status} response='${responseData}'`);
            }
            return Err(new Error(responseData || 'Request failed with status ' + response.status));
        }

        try {
            if (response.status === 204) {
                return Ok(undefined as unknown as R);
            }
            const responseData = await response.json();
            return Ok(responseData as R);
        } catch (err) {
            return Err(new Error(`Failed to parse response: ${stringifyError(err)}`));
        }
    }

    public async postLog({ environmentId, data }: { environmentId: number; data: string }): Promise<Result<void>> {
        const res = await this.fetch<void>({
            method: 'POST',
            path: `/environment/${environmentId}/log`,
            data: JSON.parse(data)
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to persist log entry: ${res.error.message}`));
        }
        return res;
    }

    public async postRecords<T = any>({
        model,
        records,
        environmentId,
        providerConfigKey,
        connectionId,
        nangoConnectionId,
        syncId,
        syncJobId,
        activityLogId,
        merging
    }: {
        model: string;
        records: T[];
        environmentId: number;
        providerConfigKey: string;
        connectionId: string;
        nangoConnectionId: number;
        syncId: string;
        syncJobId: number;
        activityLogId: string;
        merging: MergingStrategy;
    }): Promise<{ result: Result<PostRecordsSuccess>; bytesSent: number }> {
        const body = JSON.stringify({ model, records, providerConfigKey, connectionId, activityLogId, merging });
        const bytesSent = Buffer.byteLength(body, 'utf8');
        const result = await this.fetch<PostRecordsSuccess>({
            method: 'POST',
            path: `/environment/${environmentId}/connection/${nangoConnectionId}/sync/${syncId}/job/${syncJobId}/records`,
            body
        });
        if (result.isErr()) {
            return { result: Err(new Error(`Failed to save records: ${result.error.message}`)), bytesSent: 0 };
        }
        return { result, bytesSent };
    }

    public async putRecords<T = any>({
        model,
        records,
        environmentId,
        providerConfigKey,
        nangoConnectionId,
        connectionId,
        syncId,
        syncJobId,
        activityLogId,
        merging
    }: {
        model: string;
        records: T[];
        environmentId: number;
        providerConfigKey: string;
        connectionId: string;
        nangoConnectionId: number;
        syncId: string;
        syncJobId: number;
        activityLogId: string;
        merging: MergingStrategy;
    }): Promise<{ result: Result<PutRecordsSuccess>; bytesSent: number }> {
        const body = JSON.stringify({ model, records, providerConfigKey, connectionId, activityLogId, merging });
        const bytesSent = Buffer.byteLength(body, 'utf8');
        const result = await this.fetch<PutRecordsSuccess>({
            method: 'PUT',
            path: `/environment/${environmentId}/connection/${nangoConnectionId}/sync/${syncId}/job/${syncJobId}/records`,
            body
        });
        if (result.isErr()) {
            return { result: Err(new Error(`Failed to update records: ${result.error.message}`)), bytesSent: 0 };
        }
        return { result, bytesSent };
    }

    public async deleteRecords<T = any>({
        model,
        records,
        environmentId,
        providerConfigKey,
        connectionId,
        nangoConnectionId,
        syncId,
        syncJobId,
        activityLogId,
        merging
    }: {
        model: string;
        records: T[];
        environmentId: number;
        providerConfigKey: string;
        connectionId: string;
        nangoConnectionId: number;
        syncId: string;
        syncJobId: number;
        activityLogId: string;
        merging: MergingStrategy;
    }): Promise<{ result: Result<DeleteRecordsSuccess>; bytesSent: number }> {
        const body = JSON.stringify({ model, records, providerConfigKey, connectionId, activityLogId, merging });
        const bytesSent = Buffer.byteLength(body, 'utf8');
        const result = await this.fetch<DeleteRecordsSuccess>({
            method: 'DELETE',
            path: `/environment/${environmentId}/connection/${nangoConnectionId}/sync/${syncId}/job/${syncJobId}/records`,
            body
        });
        if (result.isErr()) {
            return { result: Err(new Error(`Failed to delete records: ${result.error.message}`)), bytesSent: 0 };
        }
        return { result, bytesSent };
    }

    public async deleteHardAllRecords({
        environmentId,
        nangoConnectionId,
        syncId,
        syncJobId,
        model
    }: {
        environmentId: number;
        nangoConnectionId: number;
        syncId: string;
        syncJobId: number;
        model: string;
    }): Promise<Result<DeleteHardAllRecordsSuccess>> {
        const path = `/environment/${environmentId}/connection/${nangoConnectionId}/sync/${syncId}/job/${syncJobId}/records/hard`;
        const response = await httpFetch(`${this.baseUrl}${path}`, {
            method: 'DELETE',
            headers: {
                Authorization: `Bearer ${this.bearer}`,
                'Content-Type': 'application/json',
                // Tells persist it can stream an NDJSON response. Older runners/lambdas that
                // don't send this get a single buffered JSON response instead. Remove this
                // once we have a single code path, i.e. once runner/lambda are fully deployed
                // with the streaming-aware client.
                Accept: 'application/x-ndjson'
            },
            body: JSON.stringify({ model }),
            userAgent: this.userAgent
        });

        if (!response.ok) {
            const responseData = await response.text();
            return Err(new Error(`Failed to hard delete records: ${responseData || 'Request failed with status ' + response.status}`));
        }

        let terminalLine: string | undefined;
        try {
            for await (const line of httpStreamNDJson(response)) {
                if (line.includes('"status":"done"') || line.includes('"status":"error"')) {
                    terminalLine = line;
                    break;
                }
            }
        } catch (err) {
            return Err(new Error(`Failed to hard delete records: failed to read response: ${stringifyError(err)}`));
        }
        if (!terminalLine) {
            return Err(new Error('Failed to hard delete records: stream ended without a terminal line'));
        }

        let parsed: unknown;
        try {
            parsed = JSON.parse(terminalLine);
        } catch (err) {
            return Err(new Error(`Failed to hard delete records: failed to parse response: ${stringifyError(err)}`));
        }

        const result = deleteHardAllRecordsTerminalLineSchema.safeParse(parsed);
        if (!result.success) {
            return Err(new Error(`Failed to hard delete records: unexpected response ${terminalLine}`));
        }

        if (result.data.status === 'error') {
            return Err(new Error(`Failed to hard delete records: ${result.data.error.message}`));
        }
        return Ok({ deletedCount: result.data.deletedCount, hasMore: result.data.hasMore });
    }

    public async deleteOutdatedRecords({
        model,
        environmentId,
        nangoConnectionId,
        syncId,
        syncJobId,
        activityLogId
    }: {
        model: string;
        environmentId: number;
        nangoConnectionId: number;
        syncId: string;
        syncJobId: number;
        activityLogId: string;
    }): Promise<Result<DeleteOutdatedRecordsSuccess>> {
        const path = `/environment/${environmentId}/connection/${nangoConnectionId}/sync/${syncId}/job/${syncJobId}/outdated`;
        const response = await httpFetch(`${this.baseUrl}${path}`, {
            method: 'DELETE',
            headers: {
                Authorization: `Bearer ${this.bearer}`,
                'Content-Type': 'application/json',
                // Tells persist it can stream an NDJSON response. Older runners/lambdas that
                // don't send this get a single buffered JSON response instead. Remove this
                // once we have a single code path, i.e. once runner/lambda are fully deployed
                // with the streaming-aware client.
                Accept: 'application/x-ndjson'
            },
            body: JSON.stringify({ model, activityLogId }),
            userAgent: this.userAgent
        });

        if (!response.ok) {
            const responseData = await response.text();
            return Err(new Error(`Failed to delete outdated records: ${responseData || 'Request failed with status ' + response.status}`));
        }

        let terminalLine: string | undefined;
        try {
            for await (const line of httpStreamNDJson(response)) {
                if (line.includes('"status":"done"') || line.includes('"status":"error"')) {
                    terminalLine = line;
                    break;
                }
            }
        } catch (err) {
            return Err(new Error(`Failed to delete outdated records: failed to read response: ${stringifyError(err)}`));
        }
        if (!terminalLine) {
            return Err(new Error('Failed to delete outdated records: stream ended without a terminal line'));
        }

        let parsed: unknown;
        try {
            parsed = JSON.parse(terminalLine);
        } catch (err) {
            return Err(new Error(`Failed to delete outdated records: failed to parse response: ${stringifyError(err)}`));
        }

        const result = deleteOutdatedRecordsTerminalLineSchema.safeParse(parsed);
        if (!result.success) {
            return Err(new Error(`Failed to delete outdated records: unexpected response ${terminalLine}`));
        }

        if (result.data.status === 'error') {
            return Err(new Error(`Failed to delete outdated records: ${result.data.error.message}`));
        }
        return Ok({ deletedKeys: result.data.deletedKeys });
    }

    public async getCursor({
        environmentId,
        nangoConnectionId,
        model,
        offset
    }: {
        environmentId: number;
        nangoConnectionId: number;
        model: string;
        offset: CursorOffset;
    }): Promise<Result<GetCursorSuccess>> {
        const res = await this.fetch<GetCursorSuccess>({
            method: 'GET',
            path: `/environment/${environmentId}/connection/${nangoConnectionId}/cursor`,
            params: {
                model,
                offset
            }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to get cursor: ${res.error.message}`));
        }
        return res;
    }

    public async getRecords({
        environmentId,
        nangoConnectionId,
        model,
        cursor,
        externalIds,
        limit
    }: {
        environmentId: number;
        nangoConnectionId: number;
        model: string;
        cursor?: string | undefined;
        externalIds?: string[] | undefined;
        limit?: number | undefined;
    }): Promise<Result<GetRecordsSuccess>> {
        const res = await this.fetch<GetRecordsSuccess>({
            method: 'GET',
            path: `/environment/${environmentId}/connection/${nangoConnectionId}/records`,
            params: {
                model,
                ...(cursor && { cursor }),
                ...(externalIds && { externalIds }),
                ...(limit !== undefined && { limit: String(limit) })
            }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to get records: ${res.error.message}`));
        }
        return res;
    }

    public async getAgentSessionResult({
        environmentId,
        nangoConnectionId,
        sessionId,
        recordId
    }: {
        environmentId: number;
        nangoConnectionId: number;
        sessionId: string;
        recordId: string;
    }): Promise<Result<GetAgentSessionResultSuccess>> {
        const res = await this.fetch<GetAgentSessionResultSuccess>({
            method: 'GET',
            path: `/environment/${environmentId}/connection/${nangoConnectionId}/agent-session-result/${sessionId}`,
            params: { recordId }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to get agent session result: ${res.error.message}`));
        }
        return res;
    }

    public async getCheckpoint({
        environmentId,
        nangoConnectionId,
        key
    }: {
        environmentId: number;
        nangoConnectionId: number;
        key: string;
    }): Promise<Result<GetCheckpointSuccess>> {
        const res = await this.fetch<GetCheckpointSuccess>({
            method: 'GET',
            path: `/environment/${environmentId}/connection/${nangoConnectionId}/checkpoint`,
            params: { key }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to get checkpoint: ${res.error.message}`));
        }
        return res;
    }

    public async putCheckpoint({
        environmentId,
        nangoConnectionId,
        key,
        checkpoint,
        expectedVersion
    }: {
        environmentId: number;
        nangoConnectionId: number;
        key: string;
        checkpoint: Checkpoint;
        expectedVersion: number;
    }): Promise<Result<PutCheckpointSuccess>> {
        const res = await this.fetch<PutCheckpointSuccess>({
            method: 'PUT',
            path: `/environment/${environmentId}/connection/${nangoConnectionId}/checkpoint`,
            data: { key, checkpoint, expectedVersion }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to save checkpoint: ${res.error.message}`));
        }
        return res;
    }

    public async deleteCheckpoint({
        environmentId,
        nangoConnectionId,
        key,
        expectedVersion
    }: {
        environmentId: number;
        nangoConnectionId: number;
        key: string;
        expectedVersion: number;
    }): Promise<Result<void>> {
        const res = await this.fetch<void>({
            method: 'DELETE',
            path: `/environment/${environmentId}/connection/${nangoConnectionId}/checkpoint`,
            data: { key, expectedVersion }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to delete checkpoint: ${res.error.message}`));
        }
        return res;
    }

    public async postRunnerTelemetry(environmentId: number, events: RunnerTelemetry[]): Promise<Result<void>> {
        const res = await this.fetch<void>({
            method: 'POST',
            path: `/environment/${environmentId}/runner/telemetry`,
            data: { events }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to publish runner telemetry: ${res.error.message}`));
        }
        return res;
    }

    public async putTaskAbort({ environmentId, taskId }: { environmentId: number; taskId: string }): Promise<Result<void>> {
        const res = await this.fetch<void>({
            method: 'PUT',
            path: `/environment/${environmentId}/runner/task/${taskId}/abort`
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to set abort flag: ${res.error.message}`));
        }
        return res;
    }

    public async getTaskAbort({ environmentId, taskId }: { environmentId: number; taskId: string }): Promise<Result<boolean>> {
        const res = await this.fetch<GetTaskAbortSuccess>({
            method: 'GET',
            path: `/environment/${environmentId}/runner/task/${taskId}/abort`
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to get abort flag: ${res.error.message}`));
        }
        return Ok(res.value.aborted);
    }

    /**
     * Heartbeat refresh of a sync's conflict lock. A lock that expired (e.g. refreshes failed for a while) is taken
     * again if it's free. Errs with SYNC_CONFLICT_ERROR_MESSAGE when another run holds it now.
     */
    public async refreshSyncConflict({
        isReleased,
        ...lock
    }: {
        environmentId: number;
        scriptType: 'sync';
        syncId: string;
        taskId: string;
        ttlMs: number;
        isReleased: () => boolean;
    }): Promise<Result<void>> {
        const res = await this.putSyncConflict({ ...lock, refresh: true });
        if (res.isOk() || res.error.message !== SYNC_CONFLICT_LOCK_LOST_ERROR_MESSAGE) {
            return res;
        }
        // Released while the refresh was in flight: the run is done, nothing to take back
        if (isReleased()) {
            return Ok(undefined);
        }

        logger.warning('Sync conflict lock lost, taking it again', { taskId: lock.taskId, syncId: lock.syncId });
        const retake = await this.putSyncConflict({ ...lock, refresh: false });
        // Released while taking it again: give it back, so it doesn't hold off the next run until it expires
        if (retake.isOk() && isReleased()) {
            const { ttlMs: _ttlMs, ...release } = lock;
            return this.deleteSyncConflict(release);
        }
        return retake;
    }

    public async putSyncConflict({
        environmentId,
        scriptType,
        syncId,
        taskId,
        refresh = false,
        ttlMs
    }: {
        environmentId: number;
        scriptType: 'sync';
        syncId: string;
        taskId: string;
        refresh?: boolean;
        ttlMs: number;
    }): Promise<Result<void>> {
        const res = await this.withTaskIdFallback((withTaskId) =>
            this.fetch<void>({
                method: 'PUT',
                path: `/environment/${environmentId}/runner/sync-conflict`,
                data: { scriptType, syncId, ...(withTaskId ? { taskId } : {}), refresh, ttlMs },
                // A conflict is an expected outcome
                expectedStatuses: [409]
            })
        );
        if (res.isErr()) {
            if (isPersistErrorCode(res.error.message, 'sync_conflict')) {
                return Err(new Error(SYNC_CONFLICT_ERROR_MESSAGE));
            }
            if (isPersistErrorCode(res.error.message, 'sync_conflict_same_task')) {
                return Err(new Error(SYNC_CONFLICT_SAME_TASK_ERROR_MESSAGE));
            }
            if (isPersistErrorCode(res.error.message, 'sync_conflict_lock_lost')) {
                return Err(new Error(SYNC_CONFLICT_LOCK_LOST_ERROR_MESSAGE));
            }
            return Err(new Error(`Failed to acquire sync conflict lock: ${res.error.message}`));
        }
        return res;
    }

    public async deleteSyncConflict({
        environmentId,
        scriptType,
        syncId,
        taskId
    }: {
        environmentId: number;
        scriptType: 'sync';
        syncId: string;
        taskId: string;
    }): Promise<Result<void>> {
        const res = await this.withTaskIdFallback((withTaskId) =>
            this.fetch<void>({
                method: 'DELETE',
                path: `/environment/${environmentId}/runner/sync-conflict`,
                data: { scriptType, syncId, ...(withTaskId ? { taskId } : {}) }
            })
        );
        if (res.isErr()) {
            return Err(new Error(`Failed to release sync conflict lock: ${res.error.message}`));
        }
        return res;
    }

    // TODO: remove once every persist accepts `taskId` on the sync-conflict routes.
    // An older persist rejects the unknown field with invalid_request: send it again without, and skip it for a while.
    private async withTaskIdFallback(send: (withTaskId: boolean) => Promise<Result<void>>): Promise<Result<void>> {
        if (persistRejectedTaskIdAt !== null && Date.now() - persistRejectedTaskIdAt < TASK_ID_FALLBACK_MS) {
            return send(false);
        }
        const res = await send(true);
        if (res.isErr() && isPersistErrorCode(res.error.message, 'invalid_request')) {
            persistRejectedTaskIdAt = Date.now();
            return send(false);
        }
        persistRejectedTaskIdAt = null;
        return res;
    }

    public async tryAcquireLock({
        environmentId,
        owner,
        key,
        ttlMs
    }: {
        environmentId: number;
        owner: string;
        key: string;
        ttlMs: number;
    }): Promise<Result<boolean>> {
        const res = await this.fetch<TryAcquireLockSuccess>({
            method: 'POST',
            path: `/environment/${environmentId}/runner/locks/try-acquire`,
            data: { owner, key, ttlMs }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to acquire lock: ${res.error.message}`));
        }
        return Ok(res.value.acquired);
    }

    public async releaseLock({ environmentId, owner, key }: { environmentId: number; owner: string; key: string }): Promise<Result<boolean>> {
        const res = await this.fetch<ReleaseLockSuccess>({
            method: 'POST',
            path: `/environment/${environmentId}/runner/locks/release`,
            data: { owner, key }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to release lock: ${res.error.message}`));
        }
        return Ok(res.value.released);
    }

    public async releaseAllLocks({ environmentId, owner }: { environmentId: number; owner: string }): Promise<Result<void>> {
        const res = await this.fetch<void>({
            method: 'POST',
            path: `/environment/${environmentId}/runner/locks/release-all`,
            data: { owner }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to release all locks: ${res.error.message}`));
        }
        return res;
    }

    public async hasLock({ environmentId, owner, key }: { environmentId: number; owner: string; key: string }): Promise<Result<boolean>> {
        const res = await this.fetch<HasLockSuccess>({
            method: 'GET',
            path: `/environment/${environmentId}/runner/locks`,
            params: { owner, key }
        });
        if (res.isErr()) {
            return Err(new Error(`Failed to check lock: ${res.error.message}`));
        }
        return Ok(res.value.hasLock);
    }
}

function isPersistErrorCode(message: string, code: string): boolean {
    try {
        const parsed = JSON.parse(message) as { error?: { code?: string } };
        return parsed.error?.code === code;
    } catch {
        return false;
    }
}
