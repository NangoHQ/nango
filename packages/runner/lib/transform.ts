import { types } from 'node:util';
import * as vm from 'node:vm';

import { SDKError } from '@nangohq/runner-sdk';
import { metrics } from '@nangohq/utils';

import type { CreateAnyResponse } from '@nangohq/runner-sdk';

export class InvalidTransformError extends SDKError {
    code = 'invalid_inline_source';
}

export class TransformTimeoutError extends SDKError {
    code = 'inline_function_timeout';
}

export class UnsettledTransformError extends SDKError {
    code = 'inline_function_unsettled';
}

const defaultTimeoutMs = 10_000;

const outcomePrefix = { output: 'o', error: 'e' } as const;

const AsyncFunction = vm.runInNewContext('(async function () {}).constructor') as new (...args: string[]) => unknown;

// Only strings cross the boundary. The driver settles the outcome inside the context, under the timeout, and the runner reads back one string.
// It runs as source in a context the code has not touched yet, so it can only use its argument and that context's built-ins.
function driver(prefix: typeof outcomePrefix): () => string | undefined {
    const { parse, stringify } = JSON;
    const { apply } = Reflect;
    const { then } = Promise.prototype;
    const scope = globalThis as Record<string, unknown>;
    const run = scope['run'] as (input: unknown) => Promise<unknown>;
    const input = scope['input'] as string;
    delete scope['run'];
    delete scope['input'];
    delete scope['FinalizationRegistry'];
    delete scope['WeakRef'];

    const base64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const invalidCharacter = (message: string): Error => {
        const error = new Error(message);
        error.name = 'InvalidCharacterError';
        return error;
    };
    scope['atob'] = function atob(data: unknown): string {
        let encoded = String(data).replace(/[\t\n\f\r ]/g, '');
        if (encoded.length % 4 === 0) {
            encoded = encoded.replace(/={1,2}$/, '');
        }
        if (encoded.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(encoded)) {
            throw invalidCharacter('The string to be decoded is not correctly encoded.');
        }
        let decoded = '';
        let bits = 0;
        let buffer = 0;
        for (let i = 0; i < encoded.length; i++) {
            buffer = (buffer << 6) | base64.indexOf(encoded.charAt(i));
            bits += 6;
            if (bits >= 8) {
                bits -= 8;
                decoded += String.fromCharCode((buffer >> bits) & 0xff);
                buffer &= (1 << bits) - 1;
            }
        }
        return decoded;
    };
    scope['btoa'] = function btoa(data: unknown): string {
        const str = String(data);
        for (let i = 0; i < str.length; i++) {
            if (str.charCodeAt(i) > 0xff) {
                throw invalidCharacter('Invalid character');
            }
        }
        let encoded = '';
        for (let i = 0; i < str.length; i += 3) {
            const n = (str.charCodeAt(i) << 16) | ((str.charCodeAt(i + 1) || 0) << 8) | (str.charCodeAt(i + 2) || 0);
            encoded += base64.charAt((n >> 18) & 63) + base64.charAt((n >> 12) & 63);
            encoded += i + 1 < str.length ? base64.charAt((n >> 6) & 63) : '=';
            encoded += i + 2 < str.length ? base64.charAt(n & 63) : '=';
        }
        return encoded;
    };

    let outcome: string | undefined;
    const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
    const fail = (error: unknown): void => {
        if (outcome !== undefined) {
            return;
        }
        let described: string | undefined;
        try {
            if (error !== null && (typeof error === 'object' || typeof error === 'function')) {
                const { name, message, stack, code } = error as Record<string, unknown>;
                described = stringify({ name: text(name), message: text(message), stack: text(stack), code: text(code) });
            } else {
                described = stringify({ message: stringify(error) });
            }
        } catch {
            described = undefined;
        }
        outcome = prefix.error + (typeof described === 'string' ? described : '{}');
    };
    const succeed = (output: unknown): void => {
        if (outcome !== undefined) {
            return;
        }
        try {
            const serialized = stringify(output) as string | undefined;
            outcome = prefix.output + (typeof serialized === 'string' ? serialized : 'null');
        } catch (err) {
            fail(err);
        }
    };

    try {
        void apply(then, run(parse(input)), [succeed, fail]);
    } catch (err) {
        fail(err);
    }
    return () => outcome;
}

const driverScript = new vm.Script(`'use strict';\n(${driver.toString()})(${JSON.stringify(outcomePrefix)})`);

// The code is an async function body. It reads the invocation input as `result` and its return value is the output.
export function compileTransform({
    code,
    filename,
    timeoutMs = defaultTimeoutMs
}: {
    code: string;
    filename: string;
    timeoutMs?: number | undefined;
}): CreateAnyResponse {
    let script: vm.Script;
    try {
        script = new vm.Script(`(async function (result) {\n${code}\n})`, { filename, lineOffset: -1 });
    } catch (err) {
        throw new InvalidTransformError(describeSyntaxError({ err, code, filename }));
    }
    try {
        new AsyncFunction('result', code);
    } catch {
        throw new InvalidTransformError({ message: 'The code must be a single function body' });
    }

    const runOnce = (input: unknown): unknown => {
        const sandbox = Object.create(null) as Record<string, unknown>;
        const context = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate' });
        sandbox['input'] = JSON.stringify(input ?? null);
        sandbox['run'] = script.runInContext(context);

        const startedAt = performance.now();
        let readOutcome: unknown;
        try {
            readOutcome = driverScript.runInContext(context, { timeout: timeoutMs });
        } catch (err) {
            if (!isTimeout(err)) {
                recordDuration(startedAt, 'error');
                throw new Error('The code could not be run');
            }
            recordDuration(startedAt, 'timeout');
            throw new TransformTimeoutError({
                message: `The code ran longer than ${timeoutMs / 1000}s. Do less work per call, such as filtering before sorting.`
            });
        }

        const outcome = typeof readOutcome === 'function' ? (readOutcome as () => unknown)() : undefined;
        if (typeof outcome !== 'string') {
            recordDuration(startedAt, 'unsettled');
            throw new UnsettledTransformError({ message: 'The code awaited something that never settles' });
        }
        if (outcome.startsWith(outcomePrefix.error)) {
            recordDuration(startedAt, 'error');
            throw toError(outcome.slice(outcomePrefix.error.length));
        }
        recordDuration(startedAt, 'success');
        return JSON.parse(outcome.slice(outcomePrefix.output.length)) as unknown;
    };

    return {
        type: 'function',
        description: 'Inline function',
        capabilities: { usesRecords: false, usesOutbound: false, usesCheckpoints: false, usesMetadata: false, usesInvoke: false },
        exec: (_nango, trigger) => new Promise((resolve) => resolve(runOnce(trigger.input)))
    };
}

function isTimeout(err: unknown): boolean {
    if (!types.isNativeError(err)) {
        return false;
    }
    return Object.getOwnPropertyDescriptor(err, 'code')?.value === 'ERR_SCRIPT_EXECUTION_TIMEOUT';
}

function toError(serialized: string): Error {
    const described = JSON.parse(serialized) as unknown;
    const text = (key: string): string | undefined => {
        const value = described !== null && typeof described === 'object' ? (described as Record<string, unknown>)[key] : undefined;
        return typeof value === 'string' ? value : undefined;
    };
    const code = text('code');
    return Object.assign(new Error(text('message')), { name: text('name') ?? 'Error', stack: text('stack'), ...(code !== undefined && { code }) });
}

function recordDuration(startedAt: number, outcome: 'success' | 'error' | 'timeout' | 'unsettled'): void {
    metrics.distribution(metrics.Types.RUNNER_INLINE_FUNCTION_DURATION_MS, performance.now() - startedAt, { outcome });
}

function describeSyntaxError({ err, code, filename }: { err: unknown; code: string; filename: string }): { message: string; line?: number } {
    const { message, stack } = err as { message?: unknown; stack?: unknown };
    const location = typeof stack === 'string' ? stack.split('\n', 1)[0] : undefined;
    const line = location?.startsWith(`${filename}:`) ? Number(location.slice(filename.length + 1)) : NaN;
    const lineCount = code.split('\n').length;
    return {
        message: typeof message === 'string' ? message : 'The code is not a valid function body',
        ...(Number.isInteger(line) && { line: Math.min(line, lineCount) })
    };
}
