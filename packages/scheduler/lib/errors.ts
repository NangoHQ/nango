export class TaskCapExceededError extends Error {
    public readonly groupKey: string;
    public readonly cap: number;

    constructor({ groupKey, cap }: { groupKey: string; cap: number }) {
        super(`Task cap of ${cap} exceeded for group '${groupKey}'`);
        this.name = 'TaskCapExceededError';
        this.groupKey = groupKey;
        this.cap = cap;
    }
}

export function isTaskCapExceededError(err: unknown): boolean {
    return err instanceof TaskCapExceededError;
}

export class DuplicateTaskNameError extends Error {
    constructor() {
        super('Task with this name already exists');
        this.name = 'DuplicateTaskNameError';
    }
}

export function isDuplicateTaskNameError(err: unknown): boolean {
    return err instanceof DuplicateTaskNameError;
}

export class DebounceKeyFingerprintMismatchError extends Error {
    constructor() {
        super('Debounce key is held by a task created with a different fingerprint');
        this.name = 'DebounceKeyFingerprintMismatchError';
    }
}

export function isDebounceKeyFingerprintMismatchError(err: unknown): boolean {
    return err instanceof DebounceKeyFingerprintMismatchError;
}

export class DuplicateScheduleNameError extends Error {
    constructor(scheduleName: string) {
        super(`Schedule '${scheduleName}' already exists`);
        this.name = 'DuplicateScheduleNameError';
    }
}

export function isDuplicateScheduleNameError(err: unknown): boolean {
    return err instanceof DuplicateScheduleNameError;
}

export class ScheduleTaskAlreadyRunningError extends Error {
    constructor() {
        super('A task for this schedule is already running');
        this.name = 'ScheduleTaskAlreadyRunningError';
    }
}

export function isScheduleTaskAlreadyRunningError(err: unknown): boolean {
    return err instanceof ScheduleTaskAlreadyRunningError;
}

export class ScheduleLockedError extends Error {
    constructor() {
        super('Schedule is being mutated by another operation');
        this.name = 'ScheduleLockedError';
    }
}

export function isScheduleLockedError(err: unknown): boolean {
    return err instanceof ScheduleLockedError;
}

export function isPgLockNotAvailableError(err: unknown): boolean {
    return !!err && typeof err === 'object' && (err as { code?: string }).code === '55P03';
}
