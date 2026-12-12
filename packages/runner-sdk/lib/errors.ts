import type { ActionError as ActionErrorContract, FunctionError as FunctionErrorContract } from '@nangohq/types';

export abstract class SDKError extends Error {
    abstract code: string;
    payload: Record<string, unknown>;

    constructor(payload?: Record<string, unknown>) {
        super();
        this.payload = payload || {};
    }
}

export class ExecutionAbortedSDKError extends SDKError {
    code = 'script_aborted';
}

export class ExecutionInterruptedSDKError extends SDKError {
    code = 'execution_interrupted';
}

export class ExecutionTimeoutSDKError extends SDKError {
    code = 'execution_timeout';
}

export class UnknownProviderSDKError extends SDKError {
    code = 'unknown_provider_template_in_config';
}

export class InvalidRecordSDKError extends SDKError {
    code = 'invalid_sync_record';
}

export class InvalidActionInputSDKError extends SDKError {
    code = 'invalid_action_input';
}

export class InvalidActionOutputSDKError extends SDKError {
    code = 'invalid_action_output';
}

/**
 * For external use only
 */
export class ActionError<T = Record<string, unknown>> extends Error implements ActionErrorContract<T> {
    type: string;
    payload?: Record<string, unknown>;

    constructor(payload?: T) {
        super();
        this.type = 'action_script_runtime_error';
        if (payload) {
            this.payload = payload;
        }
    }
}

export class FunctionError<T = Record<string, unknown>> extends ActionError<T> implements FunctionErrorContract<T> {
    constructor(payload?: T) {
        super(payload);
        this.type = 'function_runtime_error';
    }
}
