import type { NangoProps, RoutingContext } from '@nangohq/types';
import type { Result } from '@nangohq/utils';

export interface RuntimeAdapter {
    invoke(params: {
        taskId: string;
        nangoProps: NangoProps;
        code: string;
        codeParams: object;
        routingContext?: RoutingContext | undefined;
    }): Promise<Result<boolean>>;
    cancel(params: { taskId: string; nangoProps: NangoProps }): Promise<Result<boolean>>;
}

// Another run of the same sync is still in progress, so the run is skipped rather than failed
export class SyncConflictError extends Error {
    constructor() {
        super('Another run of this sync is still in progress');
        this.name = 'SyncConflictError';
    }
}
