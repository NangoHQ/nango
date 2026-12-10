import { report } from '@nangohq/utils';

import { publicFunctionFailure, sendFunctionFailure } from './errors.js';

import type { DebouncedExecution, FunctionInvocation, NangoError } from '@nangohq/shared';
import type { DedupKeyAlreadyUsedError, DedupKeyOriginalCall } from '@nangohq/types';
import type { Response } from 'express';

export function sendDedupKeyAlreadyUsed({
    res,
    debounced,
    publicFailure
}: {
    res: Response<DedupKeyAlreadyUsedError>;
    debounced: DebouncedExecution;
    /** Builds the `error` object the first call got, so the 409 exposes nothing more. */
    publicFailure: (err: NangoError) => unknown;
}): void {
    res.status(409).send({
        error: { code: 'dedup_key_already_used', message: 'This dedup key was already used.', original: originalCall(debounced, publicFailure) }
    });
}

function originalCall(debounced: DebouncedExecution, publicFailure: (err: NangoError) => unknown): DedupKeyOriginalCall {
    switch (debounced.status) {
        case 'succeeded':
            return { status: 'succeeded', completed_at: debounced.completedAt, output: debounced.output };
        case 'failed':
            return { status: 'failed', completed_at: debounced.completedAt, error: publicFailure(debounced.error) };
    }
}

export function sendFunctionInvocationResult({ res, result }: { res: Response; result: FunctionInvocation['result'] }): void {
    if (result.isOk()) {
        if ('statusUrl' in result.value) {
            res.setHeader('X-Nango-Invocation-Id', result.value.id);
            res.status(202).location(result.value.statusUrl).json(result.value);
            return;
        }
        if ('debounced' in result.value) {
            sendDedupKeyAlreadyUsed({ res, debounced: result.value.debounced, publicFailure: publicFunctionFailure });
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
