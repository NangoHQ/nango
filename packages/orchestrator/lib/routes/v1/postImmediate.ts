import * as z from 'zod';

import { isDuplicateTaskNameError, isTaskCapExceededError } from '@nangohq/scheduler';
import { metrics, validateRequest } from '@nangohq/utils';

import { actionArgsSchema, functionArgsSchema, onEventArgsSchema, syncAbortArgsSchema, syncArgsSchema, webhookArgsSchema } from '../../clients/validate.js';

import type { TaskType } from '../../types.js';
import type { SlidingWindowRateLimiter } from '@nangohq/kvstore';
import type { Scheduler, TaskDebounceOptions } from '@nangohq/scheduler';
import type { ApiError, Endpoint } from '@nangohq/types';
import type { EndpointRequest, EndpointResponse, Route, RouteHandler } from '@nangohq/utils';
import type { JsonObject } from 'type-fest';

const path = '/v1/immediate';
const method = 'POST';

export interface ImmediateSuccess {
    taskId: string;
    retryKey: string;
}

export interface RateLimitPayload {
    retryAfterMs: number;
}

export const immediateTaskSchema = z
    .object({
        name: z.string().min(1),
        ownerKey: z.string().optional().default(''), // for backwards compatibility. TODO: replace with z.string() once all callers are updated
        rateLimitKey: z.string().min(1).optional(),
        group: z.object({
            key: z.string().min(1),
            maxConcurrency: z.coerce.number()
        }),
        retry: z.object({
            count: z.number().int(),
            max: z.number().int()
        }),
        timeoutSettingsInSecs: z.object({
            createdToStarted: z.number().int().positive(),
            startedToCompleted: z.number().int().positive(),
            heartbeat: z.number().int().positive()
        }),
        args: z.discriminatedUnion('type', [syncArgsSchema, actionArgsSchema, webhookArgsSchema, onEventArgsSchema, syncAbortArgsSchema, functionArgsSchema])
    })
    .strict();

const debouncedImmediateTaskSchema = immediateTaskSchema
    .extend({
        debounce: z
            .object({
                // Printable ASCII, so the length in characters is the length in bytes that the key column indexes.
                key: z
                    .string()
                    .min(1)
                    .max(1024)
                    .regex(/^[\x20-\x7E]+$/),
                // Not checked against task retention: if the task is deleted before its key expires, the next call takes the key.
                ttlMs: z.number().int().positive()
            })
            .strict()
            .optional()
    })
    .refine((task) => !task.debounce || task.retry.max <= 0, { path: ['debounce'], message: 'Debounce is not supported for tasks with retries' });

export type PostImmediate = Endpoint<{
    Method: typeof method;
    Path: typeof path;
    Body: {
        name: string;
        ownerKey?: string;
        rateLimitKey?: string | undefined;
        debounce?: TaskDebounceOptions | undefined;
        group: {
            key: string;
            maxConcurrency: number;
        };
        retry: {
            count: number;
            max: number;
        };
        timeoutSettingsInSecs: {
            createdToStarted: number;
            startedToCompleted: number;
            heartbeat: number;
        };
        args: JsonObject & { type: TaskType };
    };
    Error:
        | ApiError<'immediate_failed' | 'duplicate_task_name' | 'task_cap_exceeded' | 'invalid_request'>
        | ApiError<'rate_limit_exceeded', undefined, RateLimitPayload>;
    Success: ImmediateSuccess & { debounced: boolean };
}>;

const validate = validateRequest<PostImmediate>({
    parseBody: (data: any) => {
        return z
            .preprocess((o) => {
                // for backwards compatibility
                if (o && typeof o === 'object' && 'groupKey' in o) {
                    const { groupKey, ...rest } = o;
                    return { ...rest, group: { key: groupKey, maxConcurrency: 0 } };
                }
                return o;
            }, debouncedImmediateTaskSchema)
            .parse(data);
    }
});

const handler = (scheduler: Scheduler, rateLimiter: SlidingWindowRateLimiter) => {
    return async (_req: EndpointRequest, res: EndpointResponse<PostImmediate>) => {
        const rateLimitKey = res.locals.parsedBody.rateLimitKey;
        if (rateLimitKey) {
            const rateLimit = await rateLimiter.consume(rateLimitKey, 1);
            if (rateLimit.rejected > 0) {
                metrics.increment(metrics.Types.ORCH_TASKS_REJECTED, 1, { reason: 'rate_limit' });
                res.setHeader('Retry-After', Math.max(1, Math.ceil(rateLimit.retryAfterMs / 1000)));
                res.status(429).json({
                    error: {
                        code: 'rate_limit_exceeded',
                        message: 'Rate limit exceeded',
                        payload: { retryAfterMs: rateLimit.retryAfterMs }
                    }
                });
                return;
            }
        }

        const { debounce } = res.locals.parsedBody;
        const scheduled = await scheduler.immediate(
            {
                name: res.locals.parsedBody.name,
                payload: res.locals.parsedBody.args,
                groupKey: res.locals.parsedBody.group.key,
                groupMaxConcurrency: res.locals.parsedBody.group.maxConcurrency,
                retryMax: res.locals.parsedBody.retry.max,
                retryCount: res.locals.parsedBody.retry.count,
                ownerKey: res.locals.parsedBody.ownerKey || null,
                createdToStartedTimeoutSecs: res.locals.parsedBody.timeoutSettingsInSecs.createdToStarted,
                startedToCompletedTimeoutSecs: res.locals.parsedBody.timeoutSettingsInSecs.startedToCompleted,
                heartbeatTimeoutSecs: res.locals.parsedBody.timeoutSettingsInSecs.heartbeat
            },
            { debounce }
        );
        if (scheduled.isErr()) {
            if (isTaskCapExceededError(scheduled.error)) {
                res.status(429).json({ error: { code: 'task_cap_exceeded', message: scheduled.error.message } });
                return;
            }

            if (isDuplicateTaskNameError(scheduled.error)) {
                res.status(409).json({
                    error: {
                        code: 'duplicate_task_name',
                        message: scheduled.error.message
                    }
                });
                return;
            }

            res.status(500).json({ error: { code: 'immediate_failed', message: scheduled.error.message } });
            return;
        }
        if (scheduled.value.debounced) {
            metrics.increment(metrics.Types.ORCH_TASKS_DEBOUNCED, 1, { primitive: res.locals.parsedBody.args.type });
        }
        res.status(200).json({ taskId: scheduled.value.task.id, retryKey: scheduled.value.task.retryKey!, debounced: scheduled.value.debounced });
        return;
    };
};

export const route: Route<PostImmediate> = { path, method };

export const routeHandler = (scheduler: Scheduler, rateLimiter: SlidingWindowRateLimiter): RouteHandler<PostImmediate> => {
    return {
        ...route,
        validate,
        handler: handler(scheduler, rateLimiter)
    };
};
