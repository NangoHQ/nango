import * as z from 'zod';

import { validateRequest } from '@nangohq/utils';

import { taskEvents } from '../../events.js';

import type { Scheduler, Task } from '@nangohq/scheduler';
import type { ApiError, Endpoint } from '@nangohq/types';
import type { EndpointRequest, EndpointResponse, Route, RouteHandler } from '@nangohq/utils';
import type EventEmitter from 'node:events';

const path = '/v1/dequeue';
const method = 'POST';

type PostDequeue = Endpoint<{
    Method: typeof method;
    Path: typeof path;
    Body: {
        groupKeyPattern: string;
        limit: number;
        longPolling: boolean;
    };
    Error: ApiError<'dequeue_failed'>;
    Success: Task[];
}>;

const bodySchema = z
    .object({
        limit: z.coerce.number().positive(),
        longPolling: z.coerce.boolean(),
        groupKeyPattern: z.string().min(1)
    })
    .strict();

const validate = validateRequest<PostDequeue>({
    parseBody: (data) => bodySchema.parse(data)
});

export const route: Route<PostDequeue> = { path, method };

export const routeHandler = (scheduler: Scheduler, eventEmitter: EventEmitter): RouteHandler<PostDequeue> => {
    return {
        ...route,
        validate,
        handler: handler(scheduler, eventEmitter)
    };
};

const handler = (scheduler: Scheduler, eventEmitter: EventEmitter) => {
    return async (_req: EndpointRequest, res: EndpointResponse<PostDequeue>) => {
        const { groupKeyPattern, limit, longPolling } = res.locals.parsedBody;
        const longPollingTimeoutMs = 10_000;
        const deadline = Date.now() + longPollingTimeoutMs;
        const taskCreatedEventId = taskEvents.taskCreated(groupKeyPattern);
        const canRespond = () => !res.destroyed && !res.writableEnded;
        let wakeup: PromiseWithResolvers<undefined> | undefined;
        const onWakeup = () => wakeup?.resolve(undefined);

        if (longPolling) {
            eventEmitter.on(taskCreatedEventId, onWakeup);
            res.once('close', onWakeup);
        }

        try {
            do {
                wakeup = longPolling ? Promise.withResolvers<undefined>() : undefined;
                const getTasks = await scheduler.dequeue({ groupKeyPattern, limit });
                if (!canRespond()) {
                    return;
                }
                if (getTasks.isErr()) {
                    res.status(500).json({ error: { code: 'dequeue_failed', message: getTasks.error.message } });
                    return;
                }
                if (getTasks.value.length > 0 || !wakeup) {
                    res.status(200).json(getTasks.value);
                    return;
                }

                const remaining = deadline - Date.now();
                if (remaining <= 0) {
                    break;
                }
                const timeout = setTimeout(onWakeup, remaining);
                await wakeup.promise;
                clearTimeout(timeout);
            } while (canRespond() && Date.now() < deadline);

            if (canRespond()) {
                res.status(200).send([]);
            }
        } finally {
            if (longPolling) {
                eventEmitter.removeListener(taskCreatedEventId, onWakeup);
                res.removeListener('close', onWakeup);
            }
        }
    };
};
