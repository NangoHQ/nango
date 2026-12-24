import { describe, expect, it, vi } from 'vitest';

import { createExecutable } from './executable.js';

describe('createExecutable', () => {
    it('loads a function and passes the trigger to exec', async () => {
        const executable = createExecutable(`
            exports.default = {
                type: 'function',
                async exec(nango, trigger) {
                    await nango.log(trigger.input);
                    return trigger.input;
                }
            };
        `);
        const log = vi.fn().mockResolvedValue(undefined);

        await expect(executable.exec({ log }, { kind: 'http', input: 'hello' })).resolves.toBe('hello');
        expect(log).toHaveBeenCalledExactlyOnceWith('hello');
    });

    it('allows requiring zod only', () => {
        const executable = createExecutable(`const { z } = require('zod'); exports.default = { type: 'function', exec: () => z.string().parse('ok') };`);
        expect(executable.exec({ log: vi.fn() }, { kind: 'http' })).toBe('ok');
        expect(() => createExecutable(`require('fs');`)).toThrow("Module 'fs' is not allowed");
    });

    it('rejects a default export that is not a function', () => {
        expect(() => createExecutable(`exports.default = { type: 'action', exec() {} };`)).toThrow(
            'Expected a function: a CommonJS default export created with createFunction or createTool'
        );
    });
});
