import { createSdkFacade } from '@nangohq/runner-sdk/facade';
import { defineRpcHandlers, executionMethods, jsonValueSchema, RpcPeer, sdkMethods } from '@nangohq/runner-sdk/protocol';
import { createStdioTransport } from '@nangohq/runner-sdk/transport/stdio';

import { executionAlreadyActiveError, invalidOutputError, toExecutionError } from './errors.js';
import { createExecutable } from './executable.js';

let isExecuting = false;
const transport = createStdioTransport({
    input: process.stdin,
    output: process.stdout,
    onFailure(err) {
        console.error(err);
        process.exitCode = 1;
        process.stdin.destroy();
    }
});
const peer: RpcPeer<typeof sdkMethods> = new RpcPeer(
    transport,
    sdkMethods,
    defineRpcHandlers(executionMethods, {
        async 'execution.execute'({ code, trigger }) {
            if (isExecuting) {
                throw executionAlreadyActiveError();
            }
            isExecuting = true;
            try {
                const nango = createSdkFacade(peer);
                let output: unknown;
                try {
                    output = await createExecutable(code).exec(nango, trigger);
                } catch (err) {
                    throw toExecutionError(err);
                }
                if (output === undefined) {
                    return {};
                }
                const parsed = jsonValueSchema.safeParse(output);
                if (!parsed.success) {
                    throw invalidOutputError(parsed.error.message);
                }
                return { output: parsed.data };
            } finally {
                isExecuting = false;
            }
        }
    })
);
