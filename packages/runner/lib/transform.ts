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

// Only strings cross the boundary. The driver runs first, in a context the code has not touched yet,
// and settles the outcome inside the context, under the timeout. The runner reads back one string.
const driver = new vm.Script(`(() => {
    'use strict';
    const { parse, stringify } = JSON;
    const { apply } = Reflect;
    const { then } = Promise.prototype;
    const { run, input } = globalThis;
    delete globalThis.run;
    delete globalThis.input;
    delete globalThis.FinalizationRegistry;
    delete globalThis.WeakRef;

    let outcome;
    const text = (value) => (typeof value === 'string' ? value : undefined);
    const fail = (error) => {
        if (outcome !== undefined) {
            return;
        }
        let described;
        try {
            described =
                error !== null && (typeof error === 'object' || typeof error === 'function')
                    ? stringify({ name: text(error.name), message: text(error.message), stack: text(error.stack), code: text(error.code) })
                    : stringify({ message: stringify(error) });
        } catch {
            described = undefined;
        }
        outcome = '${outcomePrefix.error}' + (typeof described === 'string' ? described : '{}');
    };
    const succeed = (output) => {
        if (outcome !== undefined) {
            return;
        }
        try {
            const serialized = stringify(output);
            outcome = '${outcomePrefix.output}' + (typeof serialized === 'string' ? serialized : 'null');
        } catch (error) {
            fail(error);
        }
    };

    try {
        apply(then, run(parse(input)), [succeed, fail]);
    } catch (error) {
        fail(error);
    }
    return () => outcome;
})()`);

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
            readOutcome = driver.runInContext(context, { timeout: timeoutMs });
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
