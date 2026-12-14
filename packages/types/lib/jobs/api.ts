import type { ApiError, Endpoint } from '../api.js';
import type { CheckpointRange } from '../checkpoint/types.js';
import type { NangoProps, RunnerOutputError, TelemetryBag } from '../runner/execution.js';
import type { FunctionRuntime } from '../runner/runtime.js';
import type { JsonValue } from 'type-fest';

export type PostHeartbeat = Endpoint<{
    Method: 'POST';
    Path: '/tasks/:taskId/heartbeat';
    Params: {
        taskId: string;
    };
    Body: never;
    Error: ApiError<'heartbeat_failed'>;
    Success: never;
}>;

export type PutTask = Endpoint<{
    Method: 'PUT';
    Path: '/tasks/:taskId';
    Params: {
        taskId: string;
    };
    Body: {
        nangoProps?: NangoProps | undefined;
        error?: RunnerOutputError | undefined;
        output?: JsonValue | undefined;
        telemetryBag: TelemetryBag;
        functionRuntime: FunctionRuntime;
        checkpoints?: CheckpointRange | undefined;
    };
    Error: ApiError<'put_task_failed'>;
    Success: never;
}>;

export type PostRegister = Endpoint<{
    Method: 'POST';
    Path: '/runners/:nodeId/register';
    Params: {
        nodeId: number;
    };
    Body: {
        url: string;
    };
    Error: ApiError<'register_failed'>;
    Success: { status: 'ok' };
}>;

export type PostIdle = Endpoint<{
    Method: 'POST';
    Path: '/runners/:nodeId/idle';
    Params: {
        nodeId: number;
    };
    Error: ApiError<'idle_failed'>;
    Success: { status: 'ok' };
}>;
