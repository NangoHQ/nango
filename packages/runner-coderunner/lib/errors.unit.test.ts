import { describe, expect, it } from 'vitest';

import { toExecutionError } from './errors.js';
import { createExecutable } from './executable.js';

interface ErrorData {
    name: string;
    message: string;
    code?: string | number;
    stacktrace: string[];
}

async function errorDataOf(execBody: string): Promise<ErrorData> {
    const executable = createExecutable(`exports.default = { type: 'function', async exec() { ${execBody} } };`);
    try {
        await executable.exec({ log: () => Promise.resolve() }, { kind: 'http' });
    } catch (err) {
        return toExecutionError(err).data as unknown as ErrorData;
    }
    throw new Error('Expected exec to throw');
}

describe('toExecutionError', () => {
    it('keeps only the first line and the frames from the function', async () => {
        const { stacktrace } = await errorDataOf(`throw new Error('boom');`);

        expect(stacktrace).toEqual(['Error: boom', expect.stringContaining('function.cjs')]);
    });

    it('keeps at most 10 lines', async () => {
        const { stacktrace } = await errorDataOf(`
            Error.stackTraceLimit = 50;
            const recurse = (depth) => { if (depth === 0) { throw new Error('boom'); } recurse(depth - 1); };
            recurse(20);
        `);

        expect(stacktrace).toHaveLength(10);
    });

    it('keeps string error codes', async () => {
        const { code } = await errorDataOf(`throw Object.assign(new Error('boom'), { code: 'ECONNREFUSED' });`);

        expect(code).toBe('ECONNREFUSED');
    });
});
