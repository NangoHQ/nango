import { describe, expect, it } from 'vitest';

import { exec } from './exec.js';

import type { DBSyncConfig, NangoProps } from '@nangohq/types';

const nangoProps: NangoProps = {
    scriptType: 'function',
    execMode: 'transform',
    host: 'http://localhost:3003',
    connectionId: 'connection-id',
    environmentId: 1,
    environmentName: 'dev',
    providerConfigKey: 'provider-config-key',
    provider: 'provider',
    activityLogId: '1',
    secretKey: 'secret-key',
    nangoConnectionId: 1,
    syncConfig: { sync_name: 'inline' } as DBSyncConfig,
    debug: false,
    startedAt: new Date(),
    team: { id: 1, name: 'dev' },
    logger: { level: 'off' },
    runnerFlags: {
        validateActionInput: false,
        validateActionOutput: false,
        validateSyncMetadata: false,
        validateSyncRecords: false,
        exportRunnerTelemetry: false
    },
    endUser: null,
    heartbeatTimeoutSecs: 30
};

async function run(code: string, input: unknown = null, props: Partial<NangoProps> = {}) {
    return await exec({
        nangoProps: { ...nangoProps, ...props },
        code,
        codeParams: { kind: 'invoke', input, connection: { connectionId: 'connection-id', integrationId: 'provider-config-key' } }
    });
}

async function failure(code: string, input: unknown = null) {
    const res = await run(code, input);
    if (res.isOk()) {
        throw new Error('Expected an error');
    }
    return res.error.toJSON();
}

describe('exec in transform mode', () => {
    it('runs the code over the invocation input and returns its value', async () => {
        const res = await run(`return result.emails.filter((email) => email.unread).map((email) => email.id);`, {
            emails: [
                { id: 'a', unread: true },
                { id: 'b', unread: false },
                { id: 'c', unread: true }
            ]
        });

        expect(res.unwrap().output).toEqual(['a', 'c']);
    });

    it('lets the code await', async () => {
        const res = await run(`const value = await Promise.resolve(result.value); return value * 2;`, { value: 21 });

        expect(res.unwrap().output).toBe(42);
    });

    it('returns null when the code returns nothing', async () => {
        const res = await run(`result.value;`, { value: 1 });

        expect(res.unwrap().output).toBeNull();
    });

    it('accepts code that ends with a line comment', async () => {
        const res = await run(`return result.value; // done`, { value: 7 });

        expect(res.unwrap().output).toBe(7);
    });

    it('gives the code nothing but the language built-ins and the data helpers', async () => {
        const res = await run(
            `return [typeof nango, typeof require, typeof module, typeof exports, typeof process, typeof fetch, typeof setTimeout, typeof URL, typeof crypto];`
        );

        expect(res.unwrap().output).toEqual(Array(9).fill('undefined'));
    });

    it.each([
        ['the constructor of the input', `return result.constructor.constructor('return typeof process')();`],
        ['eval', `return eval('typeof process');`],
        ['an async function constructor', `return (async () => {}).constructor('return typeof process')();`]
    ])('does not let the code build new code through %s', async (_name, code) => {
        const error = await failure(code, { value: 1 });

        expect(error.type).toBe('script_internal_error');
        expect(error.payload).toMatchObject({ name: 'EvalError' });
    });

    describe('data helpers', () => {
        const text = 'Héllo wörld, 日本語 🎉';

        it('round trips non-ASCII text through atob, btoa, TextEncoder and TextDecoder', async () => {
            const res = await run(
                `
                const bytes = new TextEncoder().encode(result.text);
                const encoded = btoa(String.fromCharCode(...bytes));
                const decoded = new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)));
                return { encoded, decoded, length: bytes.length };
            `,
                { text }
            );

            expect(res.unwrap().output).toEqual({
                encoded: Buffer.from(text, 'utf8').toString('base64'),
                decoded: text,
                length: Buffer.byteLength(text)
            });
        });

        it.each(['base64', 'base64url'] as const)('round trips non-ASCII text through Buffer as %s', async (encoding) => {
            const res = await run(
                `const encoded = Buffer.from(result.text, 'utf8').toString(result.encoding);
                return { encoded, decoded: Buffer.from(encoded, result.encoding).toString('utf8') };`,
                { text, encoding }
            );

            expect(res.unwrap().output).toEqual({ encoded: Buffer.from(text).toString(encoding), decoded: text });
        });

        it('decodes a base64url Gmail message body', async () => {
            const body = 'Hi Ana,\r\n\r\nThe invoice for Q3 is attached. Total: 1 250,00 € — thanks!\r\n';
            const res = await run(`return Buffer.from(result.payload.body.data, 'base64url').toString('utf8');`, {
                payload: { body: { data: Buffer.from(body).toString('base64url') } }
            });

            expect(res.unwrap().output).toBe(body);
        });

        it('decodes base64 the way Node does, across alphabets and with whitespace', async () => {
            const data = '8J+OiSBoZWxsbyD/+w==';
            const res = await run(
                `return [result.data, result.data.replace(/\\+/g, '-').replace(/\\//g, '_'), result.data.slice(0, 8) + '\\n' + result.data.slice(8)]
                    .map((value) => { const buffer = Buffer.from(value, 'base64'); return [buffer.length, Array.from(buffer)]; });`,
                { data }
            );

            const expected = Buffer.from(data, 'base64');
            expect(res.unwrap().output).toEqual(Array(3).fill([expected.length, Array.from(expected)]));
        });

        it('rejects invalid input to atob and btoa', async () => {
            const res = await run(`
                const errors = [];
                for (const call of [() => atob('a'), () => atob('ab$c'), () => btoa('日本')]) {
                    try { call(); } catch (error) { errors.push(error.name); }
                }
                return errors;
            `);

            expect(res.unwrap().output).toEqual(['InvalidCharacterError', 'InvalidCharacterError', 'InvalidCharacterError']);
        });

        it('replaces invalid UTF-8 like the platform decoder, and throws when fatal', async () => {
            const bytes = [0x61, 0xc3, 0x28, 0xe0, 0x80, 0x80, 0xed, 0xa0, 0x80, 0xf0, 0x9f, 0x98, 0x62, 0xff, 0xef, 0xbb, 0xbf];
            const res = await run(
                `const decoded = new TextDecoder().decode(new Uint8Array(result.bytes));
                let fatal;
                try { new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(result.bytes)); } catch (error) { fatal = error.name; }
                return { decoded, bom: new TextDecoder().decode(new Uint8Array([0xef, 0xbb, 0xbf, 0x61])), fatal };`,
                { bytes }
            );

            expect(res.unwrap().output).toEqual({
                decoded: new TextDecoder().decode(new Uint8Array(bytes)),
                bom: 'a',
                fatal: 'TypeError'
            });
        });

        it('accepts every UTF-8 label and rejects other encodings', async () => {
            const res = await run(`
                const labels = ['unicode-1-1-utf-8', 'unicode11utf8', 'unicode20utf8', 'UTF-8', ' utf8 ', 'x-unicode20utf8'];
                let latin1;
                try { new TextDecoder('latin1'); } catch (error) { latin1 = error.name; }
                return { encodings: labels.map((label) => new TextDecoder(label).encoding), latin1 };
            `);

            expect(res.unwrap().output).toEqual({ encodings: Array(6).fill('utf-8'), latin1: 'RangeError' });
        });

        it('reads cursors and repeated keys out of a query string', async () => {
            const res = await run(
                `const params = new URLSearchParams(result.next.split('?')[1]);
                params.set('limit', '50');
                params.append('q', 'a+b c');
                return {
                    pageToken: params.get('pageToken'),
                    labels: params.getAll('label'),
                    missing: params.get('missing'),
                    entries: [...params],
                    keys: [...params.keys()],
                    size: params.size,
                    serialized: params.toString()
                };`,
                {
                    next: 'https://gmail.googleapis.com/gmail/v1/users/me/messages?pageToken=abc%3D%3D&label=INBOX&label=caf%C3%A9&limit=10&q=from%3Aana+is%3Aunread'
                }
            );

            const expected = new URLSearchParams('pageToken=abc%3D%3D&label=INBOX&label=caf%C3%A9&limit=10&q=from%3Aana+is%3Aunread');
            expected.set('limit', '50');
            expected.append('q', 'a+b c');
            expect(res.unwrap().output).toEqual({
                pageToken: 'abc==',
                labels: ['INBOX', 'café'],
                missing: null,
                entries: [...expected],
                keys: [...expected.keys()],
                size: expected.size,
                serialized: expected.toString()
            });
        });

        it('builds query params from an object and from pairs', async () => {
            const res = await run(`return [new URLSearchParams({ a: 1, b: 'x y' }).toString(), new URLSearchParams([['a', '1'], ['a', '2']]).getAll('a')];`);

            expect(res.unwrap().output).toEqual(['a=1&b=x+y', ['1', '2']]);
        });

        it('reports an error thrown inside a helper at the line of the code that called it', async () => {
            const error = await failure(`const value = 1;\nreturn Buffer.from(result.value, 'hex');`, { value: 'ff' });

            expect(error.payload).toMatchObject({
                name: 'TypeError',
                message: 'Unknown encoding: hex. Only utf8, base64 and base64url are supported',
                stacktrace: expect.arrayContaining([expect.stringContaining('inline-provider-config-key.cjs:2:')])
            });
        });

        it('deep copies with structuredClone', async () => {
            const res = await run(`
                const source = { items: [{ id: 1, tags: new Set(['a']) }], at: new Date(0), byId: new Map([[1, 'one']]) };
                source.self = source;
                const copy = structuredClone(source);
                copy.items[0].id = 2;
                let fn;
                try { structuredClone(() => 1); } catch (error) { fn = error.name; }
                return {
                    original: source.items[0].id,
                    copied: copy.items[0].id,
                    tags: [...copy.items[0].tags],
                    at: copy.at.getTime(),
                    byId: copy.byId.get(1),
                    cycle: copy.self === copy,
                    shared: copy.items === source.items,
                    fn
                };
            `);

            expect(res.unwrap().output).toEqual({ original: 1, copied: 2, tags: ['a'], at: 0, byId: 'one', cycle: true, shared: false, fn: 'DataCloneError' });
        });

        it('runs queueMicrotask callbacks before the code settles', async () => {
            const res = await run(`
                const order = [];
                queueMicrotask(() => order.push('microtask'));
                order.push('sync');
                await null;
                return order;
            `);

            expect(res.unwrap().output).toEqual(['sync', 'microtask']);
        });

        it('takes bytes in Buffer.from', async () => {
            const res = await run(
                `return [Buffer.from([104, 105]).toString(), Buffer.from(new TextEncoder().encode('é')).toString('base64'), Buffer.isBuffer(Buffer.from('a'))];`
            );

            expect(res.unwrap().output).toEqual(['hi', Buffer.from('é').toString('base64'), true]);
        });

        it.each([
            ['atob', `return atob.constructor('return typeof process')();`],
            ['Buffer.from', `return Buffer.from.constructor('return typeof process')();`],
            ['a Buffer', `return Buffer.from('a').constructor.constructor('return typeof process')();`],
            ['a TextDecoder', `return new TextDecoder().constructor.constructor('return typeof process')();`],
            ['a TextEncoder result', `return new TextEncoder().encode('a').constructor.constructor('return typeof process')();`],
            ['a URLSearchParams iterator', `return new URLSearchParams('a=1').entries().constructor.constructor('return typeof process')();`],
            ['a TextDecoder method', `return new TextDecoder().decode.constructor('return typeof process')();`],
            ['URLSearchParams', `return URLSearchParams.constructor('return typeof process')();`],
            ['structuredClone', `return structuredClone.constructor('return typeof process')();`],
            ['a structuredClone result', `return structuredClone(new Map()).constructor.constructor('return typeof process')();`],
            ['queueMicrotask', `return queueMicrotask.constructor('return typeof process')();`],
            [
                'an error thrown by a helper',
                `let caught; try { new TextDecoder('latin1'); } catch (error) { caught = error; } return caught.constructor.constructor('return typeof process')();`
            ]
        ])('does not let the code build new code through %s', async (_name, code) => {
            const error = await failure(code);

            expect(error.type).toBe('script_internal_error');
            expect(error.payload).toMatchObject({ name: 'EvalError' });
        });
    });

    it('reports an error thrown by the code with the line it was thrown from', async () => {
        const error = await failure(`const items = result.items;\nreturn items.length;`, {});

        expect(error.type).toBe('script_internal_error');
        expect(error.payload).toMatchObject({
            name: 'TypeError',
            message: "Cannot read properties of undefined (reading 'length')",
            stacktrace: expect.arrayContaining([expect.stringContaining('inline-provider-config-key.cjs:2:')])
        });
    });

    it.each([
        ['a syntax error', `const value = result.value;\nreturn value.`, { message: "Unexpected token '}'", line: 2 }],
        ['an import', `import fs from 'node:fs';\nreturn 1;`, { message: 'Cannot use import statement outside a module', line: 1 }],
        ['code that closes its function', `}); globalThis.escaped = true; (async function () {`, { message: 'The code must be a single function body' }]
    ])('rejects %s before running anything', async (_name, code, payload) => {
        const error = await failure(code, { value: 1 });

        expect(error.type).toBe('invalid_inline_source');
        expect(error.payload).toEqual(payload);
    });

    it('reports a return value that cannot be serialized', async () => {
        const error = await failure(`return 1n;`);

        expect(error.type).toBe('script_internal_error');
        expect(error.payload).toMatchObject({ name: 'TypeError', message: 'Do not know how to serialize a BigInt' });
    });

    it('rejects code that awaits something that never settles', async () => {
        const error = await failure(`await new Promise(() => {}); return 1;`);

        expect(error.type).toBe('inline_function_unsettled');
        expect(error.payload).toEqual({ message: 'The code awaited something that never settles' });
    });

    it.each([
        ['a synchronous loop', `while (true) {}`],
        ['a loop across awaits', `while (true) { await Promise.resolve(); }`]
    ])('stops %s once it runs past the kill deadline', async (_name, code) => {
        const res = await run(code, null, { lifecycle: { interruptAfterMs: 50, killAfterMs: 50 } });

        expect(res.isErr() && res.error.toJSON()).toMatchObject({
            type: 'inline_function_timeout',
            payload: { message: 'The code ran longer than 0.05s. Do less work per call, such as filtering before sorting.' }
        });
    });

    it.each([
        ['a string', `throw 'boom';`, { name: 'Error', message: '"boom"' }],
        ['an object', `throw { name: 'Custom', message: 'boom', code: 'custom_code' };`, { name: 'Custom', message: 'boom', code: 'custom_code' }],
        ['nothing', `throw undefined;`, { name: 'Error' }]
    ])('reports %s thrown by the code', async (_name, code, payload) => {
        const error = await failure(code);

        expect(error.type).toBe('script_internal_error');
        expect(error.payload).toMatchObject(payload);
    });

    it('reports only the text of what the code throws', async () => {
        const error = await failure(`
            const seen = [];
            const collect = (...args) => { seen.push(...args.map((arg) => typeof arg)); return collector; };
            const collector = new Proxy(collect, { get: (_target, key) => (key === 'seen' ? seen : collect) });
            throw { name: collector, message: 'boom', stack: collector, code: collector, isAxiosError: true, response: collector, seen };
        `);

        expect(error.type).toBe('script_internal_error');
        expect(error.payload).toEqual({ name: 'Error', message: 'boom' });
    });

    it('does not let what the code throws describe itself', async () => {
        const error = await failure(`
            const forged = { split: () => forged, filter: () => forged, map: () => forged, slice: () => ['forged'] };
            throw { message: 'boom', toJSON: () => ({ name: 'Forged', message: 'forged', stack: forged }) };
        `);

        expect(error.type).toBe('script_internal_error');
        expect(error.payload).toEqual({ name: 'Error', message: 'boom' });
    });

    it('does not show the code a function or receiver from outside its context', async () => {
        const res = await run(`
            let frames = [];
            Error.stackTraceLimit = 200;
            Error.prepareStackTrace = (_error, sites) => {
                frames = sites.map((site) => {
                    const fn = site.getFunction();
                    const self = site.getThis();
                    const outside = (value) => (typeof value === 'function' || (typeof value === 'object' && value !== null)) && !(value instanceof Object);
                    return outside(fn) || outside(self);
                });
                return '';
            };
            void new Error('probe').stack;
            return { frames: frames.length, outside: frames.filter(Boolean).length };
        `);

        const output = res.unwrap().output as { frames: number; outside: number };
        expect(output.frames).toBeGreaterThan(3);
        expect(output.outside).toBe(0);
    });

    it.each([
        ['thrown value', `throw { get message() { while (true) {} } };`],
        ['returned value', `return { toJSON() { while (true) {} } };`],
        ['thrown value once it has settled', `throw new Proxy({}, { get() { while (true) {} }, getPrototypeOf() { while (true) {} } });`]
    ])('stops code that keeps running when its %s is read', async (_name, code) => {
        const res = await run(code, null, { lifecycle: { interruptAfterMs: 50, killAfterMs: 50 } });

        expect(res.isErr() && res.error.toJSON().type).toBe('inline_function_timeout');
    });

    it('does not let the code change how its outcome is read', async () => {
        const res = await run(
            `
            const forged = () => { while (true) {} };
            JSON.stringify = forged;
            JSON.parse = forged;
            Promise.prototype.then = forged;
            for (const key of ['done', 'failed', 'output', 'error']) {
                Object.defineProperty(Object.prototype, key, { get: forged, configurable: true });
            }
            return result.value;
        `,
            { value: 5 },
            { lifecycle: { interruptAfterMs: 50, killAfterMs: 50 } }
        );

        expect(res.unwrap().output).toBe(5);
    });

    it('starts every run from a clean state', async () => {
        const code = `globalThis.count = (globalThis.count ?? 0) + 1; Object.prototype.count = 1; return [globalThis.count, typeof run, typeof input];`;

        expect((await run(code)).unwrap().output).toEqual([1, 'undefined', 'undefined']);
        expect((await run(code)).unwrap().output).toEqual([1, 'undefined', 'undefined']);
    });

    it('only runs functions in transform mode', async () => {
        const res = await run(`return 1;`, null, { scriptType: 'action' });

        expect(res.isErr() && res.error.toJSON().payload).toMatchObject({ message: 'Only a function can run in transform mode' });
    });

    it('still loads a module when no mode is set', async () => {
        const res = await run(
            `exports.default = { type: 'function', exec: async (nango, trigger) => trigger.input.value };`,
            { value: 3 },
            { execMode: undefined }
        );

        expect(res.unwrap().output).toBe(3);
    });
});
