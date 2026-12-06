import type { TaskProps } from './models/tasks.js';
import type { JsonObject, JsonValue, SetOptional } from 'type-fest';

export const taskStates = ['CREATED', 'STARTED', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'CANCELLED'] as const;
export type TaskState = (typeof taskStates)[number];
export type TaskTerminalState = Exclude<TaskState, 'CREATED' | 'STARTED'>;
export type TaskNonTerminalState = Exclude<TaskState, TaskTerminalState>;

export interface Task {
    readonly id: string;
    readonly name: string;
    readonly payload: JsonObject;
    readonly groupKey: string;
    readonly groupMaxConcurrency: number;
    readonly retryMax: number;
    readonly retryCount: number;
    readonly startsAfter: Date;
    readonly createdToStartedTimeoutSecs: number;
    readonly startedToCompletedTimeoutSecs: number;
    readonly heartbeatTimeoutSecs: number;
    readonly createdAt: Date;
    readonly state: TaskState;
    readonly lastStateTransitionAt: Date;
    readonly lastHeartbeatAt: Date;
    readonly output: JsonValue | null;
    readonly terminated: boolean;
    readonly scheduleId: string | null;
    readonly retryKey: string | null;
    readonly ownerKey: string | null;
}

export interface TaskDebounceOptions {
    key: string;
    ttlMs: number;
    fingerprint?: string | undefined;
}

export interface CreatedTask {
    task: Task;
    debounced: boolean;
}

export type AtProps = SetOptional<Omit<TaskProps, 'scheduleId'>, 'retryKey'>;
/** Like AtProps but starts immediately (no `startsAfter`). */
export type ImmediateProps = Omit<AtProps, 'startsAfter'>;
export interface FromScheduleProps {
    scheduleName: string;
    extra: JsonObject;
}
export type ScheduleProps = Omit<Schedule, 'id' | 'state' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'nextExecutionAt'> & {
    state: Exclude<ScheduleState, 'DELETED'>;
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const scheduleStates = ['PAUSED', 'STARTED', 'DELETED'] as const;
export type ScheduleState = (typeof scheduleStates)[number];

export interface Schedule {
    readonly id: string;
    readonly name: string;
    readonly state: ScheduleState;
    readonly startsAt: Date;
    readonly frequencyMs: number;
    readonly payload: JsonObject;
    readonly groupKey: string;
    readonly retryMax: number;
    readonly createdToStartedTimeoutSecs: number;
    readonly startedToCompletedTimeoutSecs: number;
    readonly heartbeatTimeoutSecs: number;
    readonly createdAt: Date;
    readonly updatedAt: Date;
    readonly deletedAt: Date | null;
    readonly lastScheduledTaskId: string | null;
    readonly lastScheduledTaskState: TaskState | null;
    readonly nextExecutionAt: Date;
}

export interface Group {
    readonly key: string;
    readonly maxConcurrency: number;
    readonly createdAt: Date;
    readonly updatedAt: Date;
    readonly lastTaskAddedAt: Date | null;
    readonly deletedAt: Date | null;
}
