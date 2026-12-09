import { report } from '@nangohq/utils';

import { publicFunctionFailure, sendFunctionFailure } from './errors.js';

import type { FunctionInvocation, NangoError, RepeatedExecution } from '@nangohq/shared';
import type { DedupKeyAlreadyUsedError, DedupKeyOriginalCall } from '@nangohq/types';
import type { Response } from 'express';

export function sendDedupKeyAlreadyUsed({
    res,
    repeated,
    publicFailure
}: {
    res: Response<DedupKeyAlreadyUsedError>;
    repeated: RepeatedExecution;
    /** Builds the `error` object the first call got, so a repeat exposes nothing more. */
    publicFailure: (err: NangoError) => unknown;
}): void {
    res.status(409).send({
        error: { code: 'dedup_key_already_used', message: 'This dedup key was already used.', original: originalCall(repeated, publicFailure) }
    });
}

function originalCall(repeated: RepeatedExecution, publicFailure: (err: NangoError) => unknown): DedupKeyOriginalCall {
    switch (repeated.status) {
        case 'running':
            return { status: 'running' };
        case 'succeeded':
            return { status: 'succeeded', completed_at: repeated.completedAt, output: repeated.output };
        case 'failed':
            return { status: 'failed', completed_at: repeated.completedAt, error: publicFailure(repeated.error) };
    }
}

export function sendFunctionInvocationResult({ res, result }: { res: Response; result: FunctionInvocation['result'] }): void {
    if (result.isOk()) {
        if ('statusUrl' in result.value) {
            res.setHeader('X-Nango-Invocation-Id', result.value.id);
            res.status(202).location(result.value.statusUrl).json(result.value);
            return;
        }
        if ('repeated' in result.value) {
            sendDedupKeyAlreadyUsed({ res, repeated: result.value.repeated, publicFailure: publicFunctionFailure });
            return;
        }
        res.status(200).json(result.value.data);
        return;
    }

    switch (result.error.code) {
        case 'connection_not_found':
        case 'function_not_found':
            res.status(404).send({ error: { code: result.error.code, message: result.error.message } });
            return;
        case 'function_disabled':
            res.status(403).send({ error: { code: result.error.code, message: result.error.message } });
            return;
        case 'invalid_invocation':
            res.status(400).send({ error: { code: result.error.code, message: result.error.message } });
            return;
        case 'validation_error':
            res.status(400).send({ error: { code: result.error.code, message: result.error.message, errors: result.error.errors } });
            return;
        case 'function_failed':
            sendFunctionFailure({ res, cause: result.error.cause, message: result.error.message, errorToReport: result.error });
            return;
        case 'server_error':
            report(result.error);
            res.status(500).send({ error: { code: result.error.code, message: result.error.message } });
            return;
        default:
            return void ((_exhaustiveCheck: never) => {
                res.status(500).send({ error: { code: 'server_error', message: 'Unknown invocation failure' } });
            })(result.error.code);
    }
}
