import * as z from 'zod';

import { validateRequest } from '@nangohq/utils';

import { taskEvents } from '../../../../events.js';

import type { Scheduler, Task, TaskState } from '@nangohq/scheduler';
import type { ApiError, Endpoint } from '@nangohq/types';
import type { EndpointRequest, EndpointResponse, Route, RouteHandler } from '@nangohq/utils';
import type { EventEmitter } from 'node:events';
import type { JsonValue } from 'type-fest';

type GetOutput = Endpoint<{
    Method: typeof method;
    Path: typeof path;
    Params: {
        taskId: string;
    };
    Querystring: {
        longPolling?: number | undefined;
    };
    Error: ApiError<'task_not_found' | 'timeout'>;
    Success: { state: TaskState; output: JsonValue; lastStateTransitionAt: string };
}>;

const path = '/v1/tasks/:taskId/output';
const method = 'GET';

const querySchema = z.object({
    longPolling: z.coerce.number().optional()
});
const paramsSchema = z.object({ taskId: z.string().uuid() }).strict();

const validate = validateRequest<GetOutput>({
    parseQuery: (data) => querySchema.parse(data),
    parseParams: (data) => paramsSchema.parse(data)
});

const handler = (scheduler: Scheduler, eventEmitter: EventEmitter) => {
    return async (_req: EndpointRequest, res: EndpointResponse<GetOutput>) => {
        const longPollingTimeoutMs = res.locals.parsedQuery.longPolling || 120_000;
        const taskId = res.locals.parsedParams.taskId;
        const event = taskEvents.taskCompleted(taskId);

        const cleanupAndRespond = (respond: (res: EndpointResponse<GetOutput>) => void) => {
            if (timeout) {
                clearTimeout(timeout);
            }
            if (onCompletion && event) {
                eventEmitter.removeListener(event, onCompletion);
            }
            if (!res.writableEnded) {
                respond(res);
            }
        };
        const onCompletion = async () => {
            const completedTask = await scheduler.get({ taskId });
            if (completedTask.isErr()) {
                cleanupAndRespond((res) => res.status(404).json({ error: { code: 'task_not_found', message: completedTask.error.message } }));
                return;
            }
            cleanupAndRespond((res) => res.status(200).json(taskOutput(completedTask.value)));
        };
        const timeout = setTimeout(() => {
            cleanupAndRespond((res) => res.status(408).send({ error: { code: 'timeout', message: 'Long polling timeout' } }));
        }, longPollingTimeoutMs);

        if (event) {
            eventEmitter.once(event, onCompletion);
        }

        const task = await scheduler.get({ taskId });
        if (task.isErr()) {
            cleanupAndRespond((res) => res.status(404).json({ error: { code: 'task_not_found', message: task.error.message } }));
            return;
        }
        if (event && res.locals.parsedQuery.longPolling && (task.value.state === 'CREATED' || task.value.state === 'STARTED')) {
            await new Promise((resolve) => resolve(timeout));
        } else {
            cleanupAndRespond((res) => res.status(200).json(taskOutput(task.value)));
        }
        return;
    };
};

function taskOutput(task: Task): GetOutput['Success'] {
    return { state: task.state, output: task.output, lastStateTransitionAt: task.lastStateTransitionAt.toISOString() };
}

export const route: Route<GetOutput> = { path, method };

export const routeHandler = (scheduler: Scheduler, eventEmmiter: EventEmitter): RouteHandler<GetOutput> => {
    return {
        ...route,
        validate,
        handler: handler(scheduler, eventEmmiter)
    };
};
