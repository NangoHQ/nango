import { PassThrough } from 'node:stream';

import { describe, expect, it, vi } from 'vitest';

import { createStdioTransport } from './stdio.js';

describe('stdio transport', () => {
    it('frames writes and delivers split reads without waiting for earlier handlers', () => {
        const input = new PassThrough();
        const output = new PassThrough();
        const write = vi.spyOn(output, 'write');
        const onFailure = vi.fn();
        const transport = createStdioTransport({ input, output, onFailure });
        const first = Promise.withResolvers<undefined>();
        const receive = vi.fn<(frame: string) => Promise<void>>().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
        transport.onFrame(receive);

        transport.send('{"id":1}');
        transport.send('{"id":2}');
        expect(write.mock.calls).toEqual([['{"id":1}\n'], ['{"id":2}\n']]);

        input.write('{"id":');
        expect(receive).not.toHaveBeenCalled();
        input.write('1}\r\n{"id":2}\n');
        expect(receive.mock.calls).toEqual([['{"id":1}'], ['{"id":2}']]);
        expect(onFailure).not.toHaveBeenCalled();

        first.resolve(undefined);
        transport.close();
        input.write('{"id":3}\n');
        expect(receive).toHaveBeenCalledTimes(2);
        expect(() => transport.send('{"id":3}')).toThrow('Stdio transport is closed');
        expect(input.destroyed).toBe(false);
        expect(output.writableEnded).toBe(false);
    });

    const failure = new Error('failed');
    it.each<[string, (streams: { input: PassThrough; output: PassThrough }) => void]>([
        ['input stream', ({ input }) => input.emit('error', failure)],
        ['output stream', ({ output }) => output.emit('error', failure)],
        ['frame handler', ({ input }) => input.write('{"id":1}\n')]
    ])('closes with the %s failure as the cause and ignores later failures', async (_source, triggerFailure) => {
        const input = new PassThrough();
        const output = new PassThrough();
        const onFailure = vi.fn();
        const transport = createStdioTransport({ input, output, onFailure });
        transport.onFrame(() => Promise.reject(failure));
        const onClose = vi.fn();
        transport.onClose(onClose);

        triggerFailure({ input, output });
        await vi.waitFor(() => expect(onFailure).toHaveBeenCalled());
        output.emit('error', new Error('later failure'));

        expect(onFailure.mock.calls).toEqual([[failure]]);
        expect(onClose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cause: failure }));
    });
});
