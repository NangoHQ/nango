import { gunzipSync } from 'node:zlib';

import { DeleteObjectCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';

import {
    abortCheckIntervalMs,
    exec,
    heartbeatIntervalMs,
    HttpLocks,
    jobsClient,
    PersistClient,
    SYNC_CONFLICT_ERROR_MESSAGE,
    SYNC_CONFLICT_ERROR_TYPE,
    SYNC_CONFLICT_SAME_TASK_ERROR_MESSAGE,
    syncConflictTtlMs
} from '@nangohq/runner';
import { loadProviders } from '@nangohq/shared';
import { getLogger } from '@nangohq/utils';

import { lambdaInvocationSchema } from './schemas.js';

import type { FunctionExecutionRequest, LambdaInvocation, ReadinessCheckRequest } from './schemas.js';
import type { NangoProps } from '@nangohq/types';
import type { Context } from 'aws-lambda';

const logger = getLogger('lambda-function-runner');
const s3 = new S3Client();

function getNangoHost() {
    return process.env['NANGO_HOST'] || 'http://server.internal.nango';
}

function isReadinessCheckRequest(request: LambdaInvocation): request is ReadinessCheckRequest {
    return 'type' in request && request.type === 'readiness_check';
}

async function getCode(request: FunctionExecutionRequest): Promise<string> {
    if ('code' in request && request.code) {
        return request.code;
    }
    if ('codeRef' in request && request.codeRef) {
        const response = await s3.send(
            new GetObjectCommand({
                Bucket: request.codeRef.bucket,
                Key: request.codeRef.key
            })
        );
        if (!response.Body) return '';
        const bytes = await response.Body.transformToByteArray();
        return gunzipSync(Buffer.from(bytes)).toString('utf8');
    }
    return '';
}

async function deleteCodeParams(request: FunctionExecutionRequest): Promise<void> {
    try {
        if ('codeParamsRef' in request && request.codeParamsRef) {
            await s3.send(
                new DeleteObjectCommand({
                    Bucket: request.codeParamsRef.bucket,
                    Key: request.codeParamsRef.key
                })
            );
        }
    } catch (err) {
        logger.error('Error deleting code params', { error: err });
        //ignore error - the payload will be deleted by the bucket lifecycle policy
    }
}

async function getCodeParams(request: FunctionExecutionRequest): Promise<object> {
    if ('codeParams' in request && request.codeParams) {
        return request.codeParams;
    }
    if ('codeParamsRef' in request && request.codeParamsRef) {
        const response = await s3.send(
            new GetObjectCommand({
                Bucket: request.codeParamsRef.bucket,
                Key: request.codeParamsRef.key
            })
        );
        if (!response.Body) return {};
        const bytes = await response.Body.transformToByteArray();
        const json = gunzipSync(Buffer.from(bytes)).toString('utf8');
        return JSON.parse(json || '{}');
    }
    return {};
}

export const handler = async (event: unknown, context: Context): Promise<{ ok: true } | void> => {
    context.callbackWaitsForEmptyEventLoop = false;
    const parsedRequest = lambdaInvocationSchema.parse(event);
    if (isReadinessCheckRequest(parsedRequest)) {
        logger.info('Readiness check invocation received');
        return { ok: true };
    }
    const request: FunctionExecutionRequest = parsedRequest;

    const nangoProps = { ...(request.nangoProps as unknown as NangoProps) };
    const persistClient = new PersistClient(nangoProps);
    const locks = new HttpLocks({ persistClient, environmentId: nangoProps.environmentId });

    if (nangoProps.scriptType === 'sync' && nangoProps.syncId) {
        const conflictRes = await persistClient.putSyncConflict({
            environmentId: nangoProps.environmentId,
            scriptType: nangoProps.scriptType,
            syncId: nangoProps.syncId,
            taskId: request.taskId,
            ttlMs: syncConflictTtlMs
        });
        if (conflictRes.isErr()) {
            // This task already holds the lock: a repeated delivery, or an earlier attempt that crashed before
            // releasing it. Leave the task to the run that has it, or to expiry
            if (conflictRes.error.message === SYNC_CONFLICT_SAME_TASK_ERROR_MESSAGE) {
                logger.warning('Task already holds the sync lock (repeated delivery or crashed attempt), ignoring', {
                    taskId: request.taskId,
                    syncId: nangoProps.syncId
                });
                return;
            }
            if (conflictRes.error.message !== SYNC_CONFLICT_ERROR_MESSAGE) {
                logger.error('Failed to track sync for conflicts', { syncId: nangoProps.syncId, error: conflictRes.error });
                throw conflictRes.error;
            }

            // Held by another run: report it for jobs to skip. Return, don't throw, so Lambda doesn't retry.
            // The lock isn't ours, so don't release it.
            logger.warning('Sync is already running, conflict detected', {
                taskId: request.taskId,
                environmentId: nangoProps.environmentId,
                connectionId: nangoProps.connectionId,
                syncId: nangoProps.syncId,
                syncName: nangoProps.syncConfig.sync_name
            });
            const putRes = await jobsClient.putTask({
                taskId: request.taskId,
                nangoProps,
                internalAuthToken: request.internalAuthToken,
                error: { type: SYNC_CONFLICT_ERROR_TYPE, payload: { message: SYNC_CONFLICT_ERROR_MESSAGE }, status: 409 },
                telemetryBag: { customLogs: 0, proxyCalls: 0, durationMs: 0, memoryGb: Number(context.memoryLimitInMB) / 1024 },
                functionRuntime: 'lambda'
            });
            if (putRes.isErr()) {
                logger.error('Failed to report sync conflict, task will be left to expire', { error: putRes.error, taskId: request.taskId });
            }
            await deleteCodeParams(request);
            return;
        }
    }

    // Released once, before reporting the result: an interrupted sync's next run starts as soon as jobs gets it
    let conflictReleased = false;
    const releaseConflict = async () => {
        if (conflictReleased || nangoProps.scriptType !== 'sync' || !nangoProps.syncId) {
            return;
        }
        conflictReleased = true;
        const releaseRes = await persistClient.deleteSyncConflict({
            environmentId: nangoProps.environmentId,
            scriptType: nangoProps.scriptType,
            syncId: nangoProps.syncId,
            taskId: request.taskId
        });
        if (releaseRes.isErr()) {
            logger.error('Failed to release sync conflict lock', { error: releaseRes.error });
        }
    };

    let lastSuccessHeartbeatAt: number | null = null;
    // Set when another run took the conflict lock mid-run
    let lostToConflict = false;
    const startTime = Date.now();

    const abortController = new AbortController();
    const heartbeatTimeoutMs = request.nangoProps.heartbeatTimeoutSecs ? request.nangoProps.heartbeatTimeoutSecs * 1000 : heartbeatIntervalMs * 3;

    const abort = setInterval(async () => {
        try {
            const abortRes = await persistClient.getTaskAbort({ environmentId: nangoProps.environmentId, taskId: request.taskId });
            if (abortRes.isOk() && abortRes.value) {
                logger.info('Aborting task', { taskId: request.taskId });
                abortController.abort();
                clearInterval(abort);
            }
        } catch {
            // best-effort abort poll; retry on next interval
        }
    }, abortCheckIntervalMs);

    const heartbeat = setInterval(async () => {
        if (lastSuccessHeartbeatAt && lastSuccessHeartbeatAt + heartbeatTimeoutMs < Date.now()) {
            logger.error('Heartbeat failed for too long, self killing task', { taskId: request.taskId });
            abortController.abort();
            clearInterval(heartbeat);
            return;
        }

        const res = await jobsClient.postHeartbeat({ taskId: request.taskId, internalAuthToken: request.internalAuthToken });
        if (res.isOk()) {
            lastSuccessHeartbeatAt = Date.now();
        }

        if (nangoProps.scriptType === 'sync' && nangoProps.syncId && !conflictReleased) {
            const refreshRes = await persistClient.refreshSyncConflict({
                environmentId: nangoProps.environmentId,
                scriptType: nangoProps.scriptType,
                syncId: nangoProps.syncId,
                taskId: request.taskId,
                ttlMs: syncConflictTtlMs,
                isReleased: () => conflictReleased
            });
            if (refreshRes.isErr()) {
                // Another run holds the lock now: stop, so the two runs don't overlap
                if (refreshRes.error.message === SYNC_CONFLICT_ERROR_MESSAGE) {
                    logger.warning('Sync conflict lock taken by another run, aborting task', { taskId: request.taskId });
                    lostToConflict = true;
                    abortController.abort();
                    clearInterval(heartbeat);
                    return;
                }
                logger.error('Failed to refresh sync conflict lock', { error: refreshRes.error });
            }
        }
    }, heartbeatIntervalMs);
    try {
        const [code, codeParams] = await Promise.all([getCode(request), getCodeParams(request)]);
        if (code === '') {
            throw new Error('No code found');
        }
        try {
            await loadProviders();
        } catch (err) {
            logger.error('Error loading providers', { error: err });
        }
        const payload = {
            nangoProps: { ...nangoProps, host: getNangoHost() },
            code,
            codeParams,
            locks,
            abortController: abortController
        };
        const execRes = await exec(payload);
        const telemetryBag = execRes.isErr() ? execRes.error.telemetryBag : execRes.value.telemetryBag;
        const checkpoints = execRes.isErr() ? execRes.error.checkpoints : execRes.value.checkpoints;
        telemetryBag.durationMs = Date.now() - startTime;
        telemetryBag.memoryGb = Number(context.memoryLimitInMB) / 1024;
        await releaseConflict();
        const putRes = await jobsClient.putTask({
            taskId: request.taskId,
            nangoProps: request.nangoProps as unknown as NangoProps,
            functionRuntime: 'lambda',
            telemetryBag,
            checkpoints,
            internalAuthToken: request.internalAuthToken,
            // Reported as a conflict for jobs to skip: a plain abort is ignored by jobs and left to expire as failed
            ...(lostToConflict
                ? { error: { type: SYNC_CONFLICT_ERROR_TYPE, payload: { message: SYNC_CONFLICT_ERROR_MESSAGE }, status: 409 } }
                : execRes.isErr()
                  ? { error: execRes.error.toJSON() }
                  : { output: execRes.value.output as any })
        });
        if (putRes.isErr()) {
            logger.error('Failed to report task result, task will be left to expire', { error: putRes.error, taskId: request.taskId });
        }
    } catch (err: any) {
        await releaseConflict();
        const putRes = await jobsClient.putTask({
            taskId: request.taskId,
            nangoProps,
            internalAuthToken: request.internalAuthToken,
            error: {
                type: 'function_internal_error',
                payload: {
                    message: err.message as string
                },
                status: 500
            },
            telemetryBag: {
                customLogs: 0,
                proxyCalls: 0,
                durationMs: Date.now() - startTime,
                memoryGb: Number(context.memoryLimitInMB) / 1024
            },
            functionRuntime: 'lambda'
        });
        if (putRes.isErr()) {
            logger.error('Failed to report task failure, task will be left to expire', { error: putRes.error, taskId: request.taskId });
        }
    } finally {
        clearInterval(heartbeat);
        clearInterval(abort);
        await releaseConflict();
        await deleteCodeParams(request);
        logger.info(`Task ${request.taskId} completed`);
    }
};
