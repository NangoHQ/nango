import * as z from 'zod';

import { JsonRpcErrorCode } from './codes.js';
import { jsonValueSchema } from './contracts/json.js';
import { RpcHandlerError } from './handlers.js';

import type { JsonValue } from './contracts/json.js';
import type { RpcMethodDefinitions } from './contracts/methods.js';
import type { RpcHandlerRegistry } from './handlers.js';
import type { RpcTransport } from './transport.js';

const paramsSchema = z.union([z.record(z.string(), jsonValueSchema), z.array(jsonValueSchema)]);
const envelope = z.strictObject({ jsonrpc: z.literal('2.0'), id: z.union([z.string(), z.number()]) });
const rpcMessage = z.union([
    envelope.extend({ method: z.string(), params: paramsSchema.optional() }),
    envelope.extend({ result: jsonValueSchema }),
    envelope.extend({ error: z.strictObject({ code: z.number().int(), message: z.string(), data: jsonValueSchema.optional() }) })
]);

type CallArgs<Methods extends RpcMethodDefinitions<Methods>> = {
    [Name in keyof Methods & string]: undefined extends z.input<Methods[Name]['params']>
        ? [method: Name, params?: z.input<Methods[Name]['params']>]
        : [method: Name, params: z.input<Methods[Name]['params']>];
}[keyof Methods & string];
type PendingCall = { resolve: (value: JsonValue) => void; reject: (error: Error) => void };

export class RpcError extends Error {
    constructor(
        public readonly code: number,
        message: string,
        public readonly data?: JsonValue
    ) {
        super(message);
    }
}

export class RpcProtocolError extends Error {}

export class RpcPeer<OutboundMethods extends RpcMethodDefinitions<OutboundMethods>> {
    private nextId = 0;
    private readonly pending = new Map<string | number, PendingCall>();

    constructor(
        private readonly transport: RpcTransport,
        private readonly outboundMethods: OutboundMethods,
        private readonly handlers: RpcHandlerRegistry
    ) {
        this.transport.onFrame((frame) => this.receive(frame));
        this.transport.onClose((err) => this.rejectPending(err));
    }

    call<Args extends CallArgs<OutboundMethods>>(...args: Args): Promise<z.output<OutboundMethods[Args[0]]['result']>> {
        const method = args[0];
        const params = args[1];
        const schema: OutboundMethods[Args[0]]['result'] = this.outboundMethods[method].result;
        const id = ++this.nextId;
        return new Promise((resolve, reject) => {
            this.pending.set(id, {
                resolve(value) {
                    try {
                        resolve(schema.parse(value));
                    } catch (err) {
                        reject(new Error(`Invalid RPC result for ${method}`, { cause: err }));
                    }
                },
                reject
            });
            try {
                this.transport.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
            } catch (err) {
                this.pending.delete(id);
                reject(err instanceof Error ? err : new Error('Failed to send RPC request', { cause: err }));
            }
        });
    }

    private rejectPending(err: Error): void {
        for (const call of this.pending.values()) {
            call.reject(err);
        }
        this.pending.clear();
    }

    private async receive(frame: string): Promise<void> {
        let message: z.infer<typeof rpcMessage>;
        try {
            message = rpcMessage.parse(JSON.parse(frame));
        } catch (err) {
            throw new RpcProtocolError('Invalid RPC frame', { cause: err });
        }
        const { id, jsonrpc } = message;
        if ('method' in message) {
            const handler = this.handlers.get(message.method);
            if (!handler) {
                this.transport.send(JSON.stringify({ jsonrpc, id, error: { code: JsonRpcErrorCode.MethodNotFound, message: 'Method not found' } }));
                return;
            }

            let result: JsonValue;
            try {
                result = await handler(message.params);
            } catch (err) {
                const error =
                    err instanceof RpcHandlerError
                        ? { code: err.code, message: err.message, data: err.data }
                        : { code: JsonRpcErrorCode.InternalError, message: 'Internal error' };
                this.transport.send(JSON.stringify({ jsonrpc, id, error }));
                return;
            }
            this.transport.send(JSON.stringify({ jsonrpc, id, result }));
            return;
        }

        const pending = this.pending.get(id);
        if (!pending) {
            return;
        }
        this.pending.delete(id);
        if ('result' in message) {
            pending.resolve(message.result);
        } else {
            pending.reject(new RpcError(message.error.code, message.error.message, message.error.data));
        }
    }
}
