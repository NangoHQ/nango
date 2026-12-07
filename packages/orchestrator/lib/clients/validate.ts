import * as z from 'zod';

import { taskStates } from '@nangohq/scheduler';
import { Err, Ok } from '@nangohq/utils';

import { jsonSchema } from '../utils/validation.js';
import { TaskAbort, TaskAction, TaskFunction, TaskOnEvent, TaskSync, TaskSyncAbort, TaskWebhook } from './types.js';

import type { OrchestratorSchedule, OrchestratorTask } from './types.js';
import type { Schedule, Task } from '@nangohq/scheduler';
import type { Result } from '@nangohq/utils';

export const commonSchemaArgsFields = {
    connection: z.object({
        id: z.number().positive(),
        connection_id: z.string().min(1),
        provider_config_key: z.string().min(1),
        environment_id: z.number().positive()
    })
};

export const abortArgsSchema = z.object({
    type: z.literal('abort'),
    abortedTask: z.object({
        id: z.string().uuid(),
        state: z.enum(taskStates)
    }),
    reason: z.string().min(1),
    ...commonSchemaArgsFields
});

export const syncArgsSchema = z.object({
    type: z.literal('sync'),
    syncId: z.string().min(1),
    syncName: z.string().min(1),
    syncVariant: z.string().min(1).optional().default('base'), // TODO: remove optional/default
    debug: z.boolean(),
    emptyCache: z.boolean().default(false),
    ...commonSchemaArgsFields
});

export const syncAbortArgsSchema = z
    .object({
        syncId: z.string().min(1),
        syncName: z.string().min(1),
        syncVariant: z.string().min(1).optional().default('base'), // TODO: remove optional/default
        debug: z.boolean()
    })
    .merge(abortArgsSchema);

const agentSessionTaskSchema = z
    .object({
        id: z.string().uuid(),
        storeResult: z
            .object({
                recordId: z.string().uuid(),
                toolName: z.string().min(1),
                inlineMaxBytes: z.number().int().nonnegative(),
                maxBytes: z.number().int().positive()
            })
            .optional()
    })
    .transform(({ storeResult, ...session }) => ({ ...session, ...(storeResult !== undefined && { storeResult }) }));

const actionArgsObjectSchema = z.object({
    type: z.literal('action'),
    actionName: z.string().min(1),
    activityLogId: z.string(),
    input: jsonSchema,
    async: z.boolean().optional().default(false),
    agentSession: agentSessionTaskSchema.optional(),
    ...commonSchemaArgsFields
});
export const actionArgsSchema = actionArgsObjectSchema.transform(({ agentSession, ...args }) => ({
    ...args,
    ...(agentSession !== undefined && { agentSession })
}));
export const webhookArgsSchema = z.object({
    type: z.literal('webhook'),
    webhookName: z.string().min(1),
    parentSyncName: z.string().min(1),
    activityLogId: z.string(),
    input: jsonSchema,
    ...commonSchemaArgsFields
});
export const onEventArgsSchema = z.object({
    type: z.literal('on-event'),
    onEventName: z.string().min(1),
    version: z.string().min(1),
    fileLocation: z.string().min(1),
    sdkVersion: z.string().nullable(),
    activityLogId: z.string(),
    ...commonSchemaArgsFields
});

const functionBaseFields = {
    type: z.literal('function'),
    functionUuid: z.uuid()
};

const functionTriggerConnectionSchema = z.object({
    connectionId: z.string().min(1),
    integrationId: z.string().min(1)
});

const scheduleFunctionTriggerSchema = z.object({
    kind: z.literal('schedule'),
    input: z.null(),
    connection: functionTriggerConnectionSchema
});

const functionTriggerSchema = z.discriminatedUnion('kind', [
    z.object({
        kind: z.literal('invoke'),
        input: jsonSchema,
        connection: functionTriggerConnectionSchema
    }),
    z.object({
        kind: z.literal('http'),
        input: jsonSchema.optional().default(null),
        request: z.object({
            method: z.enum(['GET', 'POST', 'PATCH', 'PUT', 'DELETE']),
            path: z.string(),
            headers: z.record(z.string(), z.string()),
            query: z.record(z.string(), z.string()),
            body: jsonSchema.optional().default(null)
        }),
        subscriptions: z.array(z.string()).default([]),
        connection: functionTriggerConnectionSchema
    }),
    z.object({
        kind: z.literal('event'),
        input: z.object({ event: z.enum(['post-connection-creation', 'pre-connection-deletion', 'validate-connection']) }),
        connection: functionTriggerConnectionSchema
    }),
    scheduleFunctionTriggerSchema
]);

const functionArgsObjectSchema = z
    .object({
        ...functionBaseFields,
        activityLogId: z.string().optional(),
        variant: z.string().min(1).optional(),
        trigger: functionTriggerSchema,
        async: z.boolean().optional().default(false),
        agentSession: agentSessionTaskSchema.optional(),
        ...commonSchemaArgsFields
    })
    .strict();

export const functionArgsSchema = functionArgsObjectSchema.transform(({ activityLogId, variant, agentSession, ...args }) => ({
    ...args,
    ...(activityLogId !== undefined && { activityLogId }),
    ...(variant !== undefined && { variant }),
    ...(agentSession !== undefined && { agentSession })
}));

const commonSchemaFields = {
    id: z.string().uuid(),
    name: z.string().min(1),
    groupKey: z.string().min(1),
    groupMaxConcurrency: z.number().int().min(0).default(0),
    state: z.enum(taskStates),
    retryKey: z.string().min(1).nullable(),
    retryCount: z.number().int(),
    retryMax: z.number().int(),
    ownerKey: z.string().min(1).nullable(),
    heartbeatTimeoutSecs: z.number().min(1).default(60)
};
const abortSchema = z.object({
    ...commonSchemaFields,
    payload: abortArgsSchema
});
const syncSchema = z.object({
    ...commonSchemaFields,
    payload: syncArgsSchema
});
const syncAbortSchema = z.object({
    ...commonSchemaFields,
    payload: syncAbortArgsSchema
});
const actionSchema = z.object({
    ...commonSchemaFields,
    payload: actionArgsSchema
});
const webhookSchema = z.object({
    ...commonSchemaFields,
    payload: webhookArgsSchema
});
const onEventSchema = z.object({
    ...commonSchemaFields,
    payload: onEventArgsSchema
});
const functionSchema = z.object({
    ...commonSchemaFields,
    payload: functionArgsSchema
});

export function validateTask(task: Task): Result<OrchestratorTask> {
    const sync = syncSchema.safeParse(task);
    if (sync.success) {
        return Ok(
            TaskSync({
                id: sync.data.id,
                state: sync.data.state,
                name: sync.data.name,
                attempt: sync.data.retryCount + 1,
                attemptMax: sync.data.retryMax + 1,
                syncId: sync.data.payload.syncId,
                syncName: sync.data.payload.syncName,
                syncVariant: sync.data.payload.syncVariant,
                connection: sync.data.payload.connection,
                groupKey: sync.data.groupKey,
                groupMaxConcurrency: sync.data.groupMaxConcurrency,
                retryKey: sync.data.retryKey,
                ownerKey: sync.data.ownerKey,
                debug: sync.data.payload.debug,
                heartbeatTimeoutSecs: sync.data.heartbeatTimeoutSecs,
                emptyCache: sync.data.payload.emptyCache
            })
        );
    }
    const syncAbort = syncAbortSchema.safeParse(task);
    if (syncAbort.success) {
        return Ok(
            TaskSyncAbort({
                id: syncAbort.data.id,
                abortedTask: syncAbort.data.payload.abortedTask,
                state: syncAbort.data.state,
                name: syncAbort.data.name,
                attempt: syncAbort.data.retryCount + 1,
                attemptMax: syncAbort.data.retryMax + 1,
                syncId: syncAbort.data.payload.syncId,
                syncName: syncAbort.data.payload.syncName,
                syncVariant: syncAbort.data.payload.syncVariant,
                connection: syncAbort.data.payload.connection,
                groupKey: syncAbort.data.groupKey,
                groupMaxConcurrency: syncAbort.data.groupMaxConcurrency,
                ownerKey: syncAbort.data.ownerKey,
                retryKey: syncAbort.data.retryKey,
                reason: syncAbort.data.payload.reason,
                debug: syncAbort.data.payload.debug,
                heartbeatTimeoutSecs: syncAbort.data.heartbeatTimeoutSecs
            })
        );
    }
    const action = actionSchema.safeParse(task);
    if (action.success) {
        return Ok(
            TaskAction({
                state: action.data.state,
                id: action.data.id,
                name: action.data.name,
                attempt: action.data.retryCount + 1,
                attemptMax: action.data.retryMax + 1,
                actionName: action.data.payload.actionName,
                connection: action.data.payload.connection,
                activityLogId: action.data.payload.activityLogId,
                groupKey: action.data.groupKey,
                groupMaxConcurrency: action.data.groupMaxConcurrency,
                ownerKey: action.data.ownerKey,
                retryKey: action.data.retryKey,
                input: action.data.payload.input,
                async: action.data.payload.async,
                ...(action.data.payload.agentSession ? { agentSession: action.data.payload.agentSession } : {}),
                heartbeatTimeoutSecs: action.data.heartbeatTimeoutSecs
            })
        );
    }
    const webhook = webhookSchema.safeParse(task);
    if (webhook.success) {
        return Ok(
            TaskWebhook({
                id: webhook.data.id,
                state: webhook.data.state,
                name: webhook.data.name,
                attempt: webhook.data.retryCount + 1,
                attemptMax: webhook.data.retryMax + 1,
                webhookName: webhook.data.payload.webhookName,
                parentSyncName: webhook.data.payload.parentSyncName,
                connection: webhook.data.payload.connection,
                activityLogId: webhook.data.payload.activityLogId,
                groupKey: webhook.data.groupKey,
                groupMaxConcurrency: webhook.data.groupMaxConcurrency,
                ownerKey: webhook.data.ownerKey,
                retryKey: webhook.data.retryKey,
                input: webhook.data.payload.input,
                heartbeatTimeoutSecs: webhook.data.heartbeatTimeoutSecs
            })
        );
    }
    const onEvent = onEventSchema.safeParse(task);
    if (onEvent.success) {
        return Ok(
            TaskOnEvent({
                id: onEvent.data.id,
                state: onEvent.data.state,
                name: onEvent.data.name,
                attempt: onEvent.data.retryCount + 1,
                attemptMax: onEvent.data.retryMax + 1,
                onEventName: onEvent.data.payload.onEventName,
                version: onEvent.data.payload.version,
                connection: onEvent.data.payload.connection,
                groupKey: onEvent.data.groupKey,
                groupMaxConcurrency: onEvent.data.groupMaxConcurrency,
                ownerKey: onEvent.data.ownerKey,
                retryKey: onEvent.data.retryKey,
                fileLocation: onEvent.data.payload.fileLocation,
                sdkVersion: onEvent.data.payload.sdkVersion,
                activityLogId: onEvent.data.payload.activityLogId,
                heartbeatTimeoutSecs: onEvent.data.heartbeatTimeoutSecs
            })
        );
    }
    const func = functionSchema.safeParse(task);
    if (func.success) {
        return Ok(
            TaskFunction({
                id: func.data.id,
                state: func.data.state,
                name: func.data.name,
                attempt: func.data.retryCount + 1,
                attemptMax: func.data.retryMax + 1,
                functionUuid: func.data.payload.functionUuid,
                ...(func.data.payload.variant !== undefined && { variant: func.data.payload.variant }),
                connection: func.data.payload.connection,
                ...(func.data.payload.activityLogId !== undefined && { activityLogId: func.data.payload.activityLogId }),
                trigger: func.data.payload.trigger,
                async: func.data.payload.async,
                ...(func.data.payload.agentSession ? { agentSession: func.data.payload.agentSession } : {}),
                groupKey: func.data.groupKey,
                groupMaxConcurrency: func.data.groupMaxConcurrency,
                ownerKey: func.data.ownerKey,
                retryKey: func.data.retryKey,
                heartbeatTimeoutSecs: func.data.heartbeatTimeoutSecs
            })
        );
    }
    const abort = abortSchema.safeParse(task);
    if (abort.success) {
        return Ok(
            TaskAbort({
                id: abort.data.id,
                abortedTask: abort.data.payload.abortedTask,
                state: abort.data.state,
                name: abort.data.name,
                attempt: abort.data.retryCount + 1,
                attemptMax: abort.data.retryMax + 1,
                connection: abort.data.payload.connection,
                groupKey: abort.data.groupKey,
                groupMaxConcurrency: abort.data.groupMaxConcurrency,
                ownerKey: abort.data.ownerKey,
                retryKey: abort.data.retryKey,
                reason: abort.data.payload.reason,
                heartbeatTimeoutSecs: abort.data.heartbeatTimeoutSecs
            })
        );
    }
    return Err(`Cannot validate task ${JSON.stringify(task)}`);
}

export function validateSchedule(schedule: Schedule): Result<OrchestratorSchedule> {
    const scheduleSchema = z
        .object({
            id: z.string().uuid(),
            name: z.string().min(1),
            state: z.enum(['STARTED', 'PAUSED', 'DELETED']),
            startsAt: z.coerce.date(),
            frequencyMs: z.number().int().positive(),
            payload: jsonSchema,
            groupKey: z.string().min(1),
            retryMax: z.number().int(),
            createdToStartedTimeoutSecs: z.number().int(),
            startedToCompletedTimeoutSecs: z.number().int(),
            heartbeatTimeoutSecs: z.number().int(),
            createdAt: z.coerce.date(),
            updatedAt: z.coerce.date(),
            deletedAt: z.coerce.date().nullable(),
            lastScheduledTaskId: z.string().uuid().nullable(),
            lastScheduledTaskState: z.enum(taskStates).nullable(),
            nextExecutionAt: z.coerce.date().nullable()
        })
        .strict();
    const validation = scheduleSchema.safeParse(schedule);
    if (validation.success) {
        const schedule: OrchestratorSchedule = {
            id: validation.data.id,
            name: validation.data.name,
            state: validation.data.state,
            frequencyMs: validation.data.frequencyMs,
            nextDueDate: validation.data.state == 'STARTED' ? validation.data.nextExecutionAt : null
        };
        return Ok(schedule);
    }
    return Err(new Error('Cannot validate schedule', { cause: { err: validation.error, context: schedule } }));
}
