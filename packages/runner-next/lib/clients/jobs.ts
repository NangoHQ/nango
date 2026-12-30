import { Err, Ok } from '@nangohq/utils';

import { envs } from '../env.js';

import type { PutTask } from '@nangohq/types';
import type { Result } from '@nangohq/utils';

type PutTaskBody = Omit<PutTask['Body'], 'nangoProps'> & { nangoProps: unknown };

export async function putTask({
    taskId,
    internalAuthToken,
    body
}: {
    taskId: string;
    internalAuthToken: string | undefined;
    body: PutTaskBody;
}): Promise<Result<void>> {
    try {
        const res = await fetch(`${envs.JOBS_SERVICE_URL}/tasks/${encodeURIComponent(taskId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', ...(internalAuthToken ? { Authorization: `Bearer ${internalAuthToken}` } : {}) },
            body: JSON.stringify(body)
        });
        // TODO: on 413, resend a small script_output_too_large error like the current runner's jobs client, otherwise the task never reaches a terminal state.
        if (!res.ok) {
            return Err(new Error(`put_task_failed: status=${res.status}`));
        }
        return Ok(undefined);
    } catch (err) {
        return Err(err);
    }
}
