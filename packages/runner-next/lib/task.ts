import { spawn } from 'node:child_process';

import { defineRpcHandlers, executionMethods, ExecutionRpcErrorCode, RpcError, RpcPeer, sdkMethods } from '@nangohq/runner-sdk/protocol';
import { createStdioTransport } from '@nangohq/runner-sdk/transport/stdio';
import { getLogger, stringifyError } from '@nangohq/utils';

import { putTask } from './clients/jobs.js';
import { coderunnerPath } from './env.js';

import type { JsonValue } from '@nangohq/runner-sdk/protocol';
import type { PostRunnerTasks, RunnerOutputError } from '@nangohq/types';

const logger = getLogger('RunnerNext');

type Task = PostRunnerTasks['Body'];
type Outcome = { output: JsonValue | undefined } | { error: RunnerOutputError };

export async function runTask(task: Task): Promise<void> {
    const startedAt = Date.now();
    let customLogs = 0;
    const outcome = await execute(task, () => customLogs++);
    // TODO: retry with backoff on network errors and jobs 5xx/429 (or reuse the shared jobs client). A single failed attempt leaves the task unfinished.
    const res = await putTask({
        taskId: task.taskId,
        internalAuthToken: task.internalAuthToken,
        body: {
            nangoProps: task.echo,
            ...outcome,
            telemetryBag: { customLogs, proxyCalls: 0, durationMs: Date.now() - startedAt, memoryGb: 0 },
            functionRuntime: 'runner'
        }
    });
    if (res.isErr()) {
        logger.error('Failed to report task result', { taskId: task.taskId, error: res.error });
    }
}

async function execute({ taskId, code, trigger, context }: Task, onLog: () => void): Promise<Outcome> {
    const child = spawn(process.execPath, [coderunnerPath], { env: { PATH: process.env['PATH'] }, stdio: ['pipe', 'pipe', 'inherit'] });
    child.once('error', (err) => logger.error('Code runner process failed', { taskId, error: err }));
    const transport = createStdioTransport({
        input: child.stdout,
        output: child.stdin,
        onFailure: (err) => logger.error('Code runner transport failed', { taskId, error: err })
    });
    const peer = new RpcPeer(
        transport,
        executionMethods,
        defineRpcHandlers(sdkMethods, {
            'log.write'({ entries }) {
                for (const entry of entries) {
                    onLog();
                    logger[entry.level === 'warn' ? 'warning' : entry.level](entry.message, { taskId });
                }
                return null;
            }
        })
    );

    try {
        const result = await peer.call('execution.execute', {
            mode: 'sdk',
            code,
            trigger,
            context: { kind: 'function', ...context }
        });
        return { output: result.output };
    } catch (err) {
        if (err instanceof RpcError && userErrorCodes.has(err.code)) {
            return { error: userError(err) };
        }
        logger.error('Code runner failed', { taskId, error: err });
        return { error: runtimeError(err instanceof RpcError ? err.message : stringifyError(err)) };
    } finally {
        transport.close();
        child.stdin.end();
        child.kill();
    }
}

const userErrorCodes = new Set<number>([ExecutionRpcErrorCode.UserCodeFailed, ExecutionRpcErrorCode.SdkCallFailed, ExecutionRpcErrorCode.InvalidOutput]);

function userError(err: RpcError): RunnerOutputError {
    const payload = err.data !== null && typeof err.data === 'object' && !Array.isArray(err.data) ? err.data : { message: err.message };
    return { type: 'script_internal_error', payload, status: 500 };
}

function runtimeError(message: string): RunnerOutputError {
    return { type: 'function_runtime_error', payload: { message }, status: 500 };
}
