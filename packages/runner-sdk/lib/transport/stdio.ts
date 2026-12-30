import { createInterface } from 'node:readline';

import type { RpcTransport } from '../protocol/transport.js';
import type { Readable, Writable } from 'node:stream';

interface StdioTransportOptions {
    input: Readable;
    output: Writable;
    onFailure: (err: unknown) => void;
}

interface StdioTransport extends RpcTransport {
    close(): void;
}

// IMPORTANT: stdio isn't a production-ready transport.
// - Inbound frame size isn't capped on purpose.
// - Outbound writes ignores backpressure.
export function createStdioTransport({ input, output, onFailure }: StdioTransportOptions): StdioTransport {
    const reader = createInterface({ input, terminal: false, crlfDelay: Infinity });
    let receiver: ((frame: string) => Promise<void>) | undefined;
    let closeHandler: ((err: Error) => void) | undefined;
    let closed = false;
    let failure: unknown;
    const close = () => {
        if (closed) {
            return;
        }
        closed = true;
        receiver = undefined;
        reader.off('line', onLine);
        reader.off('close', close);
        reader.close();
        closeHandler?.(new Error('Stdio transport closed', { cause: failure }));
    };
    const fail = (err: unknown) => {
        if (closed) {
            return;
        }
        failure = err;
        close();
        onFailure(err);
    };
    const onLine = (frame: string) => {
        if (receiver) {
            void receiver(frame).catch(fail);
        }
    };
    reader.on('line', onLine);
    reader.on('close', close);
    reader.on('error', fail);
    output.on('error', fail);

    return {
        send(frame) {
            if (closed) {
                throw new Error('Stdio transport is closed');
            }
            output.write(`${frame}\n`);
        },
        onFrame(receive) {
            receiver = receive;
        },
        onClose(handle) {
            closeHandler = handle;
        },
        close
    };
}
