import { Err, getLogger, Ok } from '@nangohq/utils';

import { runnerAuth } from '../internal-auth.js';

import type { RuntimeAdapter } from './adapter.js';
import type { NangoProps, PostRunnerTasks } from '@nangohq/types';
import type { Result } from '@nangohq/utils';

const logger = getLogger('RunnerNextRuntimeAdapter');

export class RunnerNextRuntimeAdapter implements RuntimeAdapter {
    constructor(private readonly url: string) {}

    async invoke(params: { taskId: string; nangoProps: NangoProps; code: string; codeParams: object }): Promise<Result<boolean>> {
        if (params.nangoProps.scriptType !== 'function') {
            return Err(new Error('runner-next only runs functions'));
        }
        try {
            const { nangoProps, internalAuthToken } = await runnerAuth(params.taskId, params.nangoProps);
            const body: PostRunnerTasks['Body'] = {
                taskId: params.taskId,
                code: params.code,
                trigger: params.codeParams,
                context: {
                    accountId: nangoProps.team.id,
                    environmentName: nangoProps.environmentName,
                    connection: { connectionId: nangoProps.connectionId, providerConfigKey: nangoProps.providerConfigKey, provider: nangoProps.provider }
                },
                echo: nangoProps,
                ...(internalAuthToken ? { internalAuthToken } : {})
            };
            const res = await fetch(new URL('/tasks', this.url), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
            if (!res.ok) {
                return Err(new Error(`runner-next rejected the task: status=${res.status}`));
            }
            return Ok(true);
        } catch (err) {
            logger.error('runner-next was unable to execute the function', { error: err, taskId: params.taskId });
            return Err(new Error('runner-next was unable to execute the function', { cause: err }));
        }
    }

    cancel(): Promise<Result<boolean>> {
        return Promise.resolve(Err(new Error('Cancellation is not supported by runner-next')));
    }
}
