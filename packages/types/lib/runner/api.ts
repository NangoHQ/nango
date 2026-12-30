import type { ApiError, Endpoint } from '../api.js';

export interface RunnerTaskContext {
    accountId: number;
    environmentName: string;
    connection: { connectionId: string; providerConfigKey: string; provider: string };
}

export type PostRunnerTasks = Endpoint<{
    Method: 'POST';
    Path: '/tasks';
    Body: {
        taskId: string;
        code: string;
        trigger: unknown;
        context: RunnerTaskContext;
        internalAuthToken?: string | undefined;
        // Opaque to the runner. Sent back unchanged as `nangoProps` on PUT /tasks/:taskId, which jobs needs to process the result.
        echo: unknown;
    };
    Error: ApiError<'invalid_request'>;
    Success: { status: 'accepted' };
}>;
