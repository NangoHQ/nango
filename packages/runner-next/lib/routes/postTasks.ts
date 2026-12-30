import * as z from 'zod';

import { getLogger, validateRequest } from '@nangohq/utils';

import { runTask } from '../task.js';

import type { PostRunnerTasks } from '@nangohq/types';
import type { EndpointRequest, EndpointResponse, Route, RouteHandler } from '@nangohq/utils';

const bodySchema = z
    .object({
        taskId: z.string().min(1),
        code: z.string(),
        trigger: z.unknown(), // opaque to the runner
        context: z.strictObject({
            accountId: z.number(),
            environmentName: z.string(),
            connection: z.strictObject({
                connectionId: z.string(),
                providerConfigKey: z.string(),
                provider: z.string()
            })
        }),
        internalAuthToken: z.string().optional(),
        echo: z.unknown()
    })
    .strict();

const validate = validateRequest<PostRunnerTasks>({
    parseBody: (data) => bodySchema.parse(data)
});

const logger = getLogger('RunnerNext');

const handler = (_req: EndpointRequest, res: EndpointResponse<PostRunnerTasks>) => {
    logger.info('Received task', { taskId: res.locals.parsedBody.taskId });
    res.status(202).json({ status: 'accepted' });
    void runTask(res.locals.parsedBody);
};

export const route: Route<PostRunnerTasks> = { method: 'POST', path: '/tasks' };

export const routeHandler: RouteHandler<PostRunnerTasks> = {
    ...route,
    validate,
    handler
};
