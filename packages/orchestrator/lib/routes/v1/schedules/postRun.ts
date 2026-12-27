import * as z from 'zod';

import { isScheduleLockedError, isScheduleTaskAlreadyRunningError } from '@nangohq/scheduler';
import { validateRequest } from '@nangohq/utils';

import type { Scheduler } from '@nangohq/scheduler';
import type { ApiError, Endpoint } from '@nangohq/types';
import type { EndpointRequest, EndpointResponse, Route, RouteHandler } from '@nangohq/utils';
import type { JsonObject } from 'type-fest';

const path = '/v1/schedules/run';
const method = 'POST';

export type PostScheduleRun = Endpoint<{
    Method: typeof method;
    Path: typeof path;
    Body: {
        scheduleName: string;
        extra: JsonObject;
    };
    Error: ApiError<'recurring_run_failed' | 'schedule_task_already_running' | 'schedule_locked'>;
    Success: { scheduleId: string };
}>;

const bodySchema = z.object({ scheduleName: z.string().min(1), extra: z.record(z.string(), z.json()).default({}) }).strict();

const validate = validateRequest<PostScheduleRun>({
    parseBody: (data: any) => bodySchema.parse(data)
});

const handler = (scheduler: Scheduler) => {
    return async (_req: EndpointRequest, res: EndpointResponse<PostScheduleRun>) => {
        const scheduled = await scheduler.immediate({
            scheduleName: res.locals.parsedBody.scheduleName,
            extra: res.locals.parsedBody.extra
        });
        if (scheduled.isErr()) {
            if (isScheduleTaskAlreadyRunningError(scheduled.error)) {
                res.status(409).json({ error: { code: 'schedule_task_already_running', message: scheduled.error.message } });
                return;
            }
            if (isScheduleLockedError(scheduled.error)) {
                res.status(409).json({ error: { code: 'schedule_locked', message: scheduled.error.message } });
                return;
            }
            res.status(500).json({ error: { code: 'recurring_run_failed', message: scheduled.error.message } });
            return;
        }
        res.status(200).json({ scheduleId: scheduled.value.task.id });
        return;
    };
};

export const route: Route<PostScheduleRun> = { path, method };

export const routeHandler = (scheduler: Scheduler): RouteHandler<PostScheduleRun> => {
    return {
        ...route,
        validate,
        handler: handler(scheduler)
    };
};
