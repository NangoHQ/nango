import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import * as z from 'zod';

import { JsonRpcErrorCode } from './codes.js';
import { sdkMethods } from './contracts/sdk.js';
import { defineRpcHandlers } from './handlers.js';
import { RpcPeer, RpcProtocolError } from './peer.js';

import type { executionMethods, ExecutionMethods } from './contracts/execution.js';
import type { JsonValue } from './contracts/json.js';
import type { SdkMethods } from './contracts/sdk.js';
import type { RpcHandlerRegistry, RpcHandlers } from './handlers.js';
import type { RpcTransport } from './transport.js';

type ReceiveFrame = Parameters<RpcTransport['onFrame']>[0];
const executionFixtureMethods = { 'execution.execute': { params: z.strictObject({}), result: z.strictObject({ output: z.string() }) } };

function inMemoryInbox() {
    let receiver: ReceiveFrame;
    let closeHandler: (err: Error) => void;
    return {
        deliver: (frame: string) => queueMicrotask(() => void receiver(frame)),
        onFrame: (receive: ReceiveFrame) => {
            receiver = receive;
        },
        onClose: (handle: (err: Error) => void) => {
            closeHandler = handle;
        },
        close: (err: Error) => closeHandler(err)
    };
}

function inMemoryPeers(supervisorHandlers: RpcHandlerRegistry, codeRunnerHandlers: RpcHandlerRegistry) {
    const supervisorInbox = inMemoryInbox();
    const codeRunnerInbox = inMemoryInbox();
    return {
        supervisor: new RpcPeer(
            { send: codeRunnerInbox.deliver, onFrame: supervisorInbox.onFrame, onClose: supervisorInbox.onClose },
            executionFixtureMethods,
            supervisorHandlers
        ),
        codeRunner: new RpcPeer(
            { send: supervisorInbox.deliver, onFrame: codeRunnerInbox.onFrame, onClose: codeRunnerInbox.onClose },
            sdkMethods,
            codeRunnerHandlers
        )
    };
}

async function receiveRawRequest(handlers: RpcHandlerRegistry, request: JsonValue): Promise<unknown> {
    const inbox = inMemoryInbox();
    const response = Promise.withResolvers<string>();
    void new RpcPeer({ send: response.resolve, onFrame: inbox.onFrame, onClose: inbox.onClose }, {}, handlers);
    inbox.deliver(JSON.stringify(request));
    return JSON.parse(await response.promise) as unknown;
}

async function fixtureFunction(nango: { log: (message: string) => Promise<void> }) {
    await nango.log('hello');
    return 'done';
}

describe('runner RPC peer', () => {
    it('checks outgoing method names and params against the remote contract', () => {
        type SdkCall = Parameters<RpcPeer<typeof sdkMethods>['call']>;
        expectTypeOf<['log.write', { entries: { level: 'info'; message: string }[] }]>().toExtend<SdkCall>();
        expectTypeOf<['log.write', { entries: { level: 'info'; message: number }[] }]>().not.toExtend<SdkCall>();
        expectTypeOf<['log.write']>().not.toExtend<SdkCall>();
        type ExecuteCall = ['execution.execute', ExecutionMethods['execution.execute']['params']];
        expectTypeOf<ExecuteCall>().not.toExtend<SdkCall>();
        expectTypeOf<ExecuteCall>().toExtend<Parameters<RpcPeer<typeof executionMethods>['call']>>();
    });

    it('requires the declared handler names and result types', () => {
        expectTypeOf<{ 'log.read': () => null }>().not.toExtend<RpcHandlers<typeof sdkMethods>>();
        expectTypeOf<SdkMethods['log.write']['result']>().toEqualTypeOf<null>();
    });

    it('rejects invalid handler results before sending a success reply', async () => {
        const handlers = defineRpcHandlers(sdkMethods, {
            // @ts-expect-error Simulate an invalid result at runtime.
            'log.write': () => Promise.resolve(true)
        });
        await expect(receiveRawRequest(handlers, { jsonrpc: '2.0', id: 1, method: 'log.write', params: { entries: [] } })).resolves.toEqual({
            jsonrpc: '2.0',
            id: 1,
            error: { code: JsonRpcErrorCode.InternalError, message: 'Internal error' }
        });
    });

    it('rejects an invalid reply using the schema for that pending call', async () => {
        const inbox = inMemoryInbox();
        const peer = new RpcPeer(
            { send: vi.fn(), onFrame: inbox.onFrame, onClose: inbox.onClose },
            { ...sdkMethods, ...executionFixtureMethods },
            defineRpcHandlers({}, {})
        );
        const log = peer.call('log.write', { entries: [] });
        const execution = peer.call('execution.execute', {});
        expectTypeOf(log).toEqualTypeOf<Promise<null>>();
        expectTypeOf(execution).toEqualTypeOf<Promise<{ output: string }>>();

        inbox.deliver(JSON.stringify({ jsonrpc: '2.0', id: 2, result: { output: 42 } }));
        inbox.deliver(JSON.stringify({ jsonrpc: '2.0', id: 1, result: null }));
        await expect(execution).rejects.toMatchObject({
            message: 'Invalid RPC result for execution.execute',
            cause: { issues: [{ code: 'invalid_type', path: ['output'] }] }
        });
        await expect(log).resolves.toBeNull();
    });

    it('rejects pending calls when the transport closes', async () => {
        const inbox = inMemoryInbox();
        const peer = new RpcPeer({ send: vi.fn(), onFrame: inbox.onFrame, onClose: inbox.onClose }, sdkMethods, defineRpcHandlers({}, {}));
        const log = peer.call('log.write', { entries: [] });
        const closeError = new Error('closed');
        inbox.close(closeError);
        await expect(log).rejects.toBe(closeError);
    });

    it('rejects an invalid frame with a protocol error', async () => {
        let receive!: ReceiveFrame;
        void new RpcPeer(
            {
                send: vi.fn(),
                onFrame: (handle) => {
                    receive = handle;
                },
                onClose: vi.fn()
            },
            {},
            defineRpcHandlers({}, {})
        );
        await expect(receive('not json')).rejects.toBeInstanceOf(RpcProtocolError);
    });

    it('handles a log request while the execution request is pending', async () => {
        const logReceived = Promise.withResolvers<undefined>();
        const logAcknowledged = Promise.withResolvers<null>();
        const writeLog = vi.fn(() => {
            logReceived.resolve(undefined);
            return logAcknowledged.promise;
        });
        const { supervisor, codeRunner } = inMemoryPeers(
            defineRpcHandlers(sdkMethods, { 'log.write': writeLog }),
            // Run a preloaded fixture; loading customer code is not part of this test.
            defineRpcHandlers(executionFixtureMethods, {
                async 'execution.execute'() {
                    return {
                        output: await fixtureFunction({
                            async log(message) {
                                await codeRunner.call('log.write', { entries: [{ level: 'info', message }] });
                            }
                        })
                    };
                }
            })
        );

        const completed = vi.fn();
        const execution = supervisor.call('execution.execute', {}).then(completed);

        await logReceived.promise;
        // Drain any queued frame deliveries before allowing the supervisor to acknowledge the log.
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(writeLog).toHaveBeenCalledExactlyOnceWith({ entries: [{ level: 'info', message: 'hello' }] });
        expect(completed).not.toHaveBeenCalled();

        logAcknowledged.resolve(null);
        await execution;
        expect(completed).toHaveBeenCalledExactlyOnceWith({ output: 'done' });
    });

    it.each(['unknown', 'constructor'])('rejects an unregistered method: %s', async (method) => {
        await expect(receiveRawRequest(defineRpcHandlers({}, {}), { jsonrpc: '2.0', id: 1, method })).resolves.toMatchObject({
            id: 1,
            error: { code: JsonRpcErrorCode.MethodNotFound, message: 'Method not found' }
        });
    });

    it('rejects invalid params before calling the handler', async () => {
        const writeLog = vi.fn(() => null);
        const handlers = defineRpcHandlers(sdkMethods, { 'log.write': writeLog });

        await expect(
            receiveRawRequest(handlers, { jsonrpc: '2.0', id: 1, method: 'log.write', params: { entries: [{ level: 'info', message: 42 }] } })
        ).resolves.toMatchObject({ id: 1, error: { code: JsonRpcErrorCode.InvalidParams, message: 'Invalid params' } });
        expect(writeLog).not.toHaveBeenCalled();
    });
});
