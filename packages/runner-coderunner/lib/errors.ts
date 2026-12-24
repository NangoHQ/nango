import { SdkCallError } from '@nangohq/runner-sdk/facade';
import { ExecutionRpcErrorCode, RpcHandlerError } from '@nangohq/runner-sdk/protocol';

import { functionFilename } from './executable.js';

import type { JsonValue } from '@nangohq/runner-sdk/protocol';

function formatStackTrace(stack: string): string[] {
    return stack
        .split('\n')
        .filter((line, index) => index === 0 || line.includes(functionFilename))
        .map((line) => line.trim())
        .slice(0, 10);
}

function errorCode(err: object): string | number | undefined {
    if (!('code' in err)) {
        return undefined;
    }
    const { code } = err;
    return typeof code === 'string' || (typeof code === 'number' && Number.isFinite(code)) ? code : undefined;
}

function describeError(err: unknown): JsonValue {
    try {
        if (typeof err !== 'object' || err === null) {
            return { name: 'Error', message: String(err) };
        }
        const code = errorCode(err);
        return {
            name: 'name' in err ? String(err.name) : 'Error',
            message: 'message' in err ? String(err.message) : (JSON.stringify(err) ?? 'Unknown error'),
            ...(code === undefined ? {} : { code }),
            ...('stack' in err && typeof err.stack === 'string' ? { stacktrace: formatStackTrace(err.stack) } : {})
        };
    } catch {
        return { name: 'Error', message: 'Unreadable error' };
    }
}

export function toExecutionError(err: unknown): RpcHandlerError {
    if (err instanceof SdkCallError) {
        return new RpcHandlerError(ExecutionRpcErrorCode.SdkCallFailed, 'SDK call failed', { method: err.method, cause: describeError(err.cause) });
    }
    return new RpcHandlerError(ExecutionRpcErrorCode.UserCodeFailed, 'User code failed', describeError(err));
}

export function executionAlreadyActiveError(): RpcHandlerError {
    return new RpcHandlerError(ExecutionRpcErrorCode.AlreadyActive, 'An execution is already active');
}

export function invalidOutputError(message: string): RpcHandlerError {
    return new RpcHandlerError(ExecutionRpcErrorCode.InvalidOutput, 'Output is not JSON', { message });
}
