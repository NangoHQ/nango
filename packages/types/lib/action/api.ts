import type { ApiEndpoint, ApiError } from '../api.js';

/**
 * Codes sent when an action function fails.
 * Codes Nango does not recognize, including a custom `ActionError.type`, are sent prefixed with `unhandled_`.
 */
export type ActionFailureCode =
    | 'action_failure'
    | 'action_script_failure'
    | 'action_script_runtime_error'
    | 'function_runtime_error'
    | 'invalid_action_input'
    | 'invalid_action_output'
    | 'execution_timeout'
    | 'script_aborted'
    | 'script_internal_error'
    | 'script_invalid_error'
    | 'script_network_error'
    | 'script_output_too_large'
    | 'function_runtime_out_of_memory'
    | 'function_runtime_timed_out'
    | 'function_runtime_other'
    | 'function_runtime_event_age_exceeded'
    | `unhandled_${string}`;

/**
 * `payload` is the object passed to `ActionError`; a non-object payload is wrapped as `{ message }`.
 */
export type ActionFailureError = ApiError<ActionFailureCode, undefined, unknown> & {
    error: { additional_properties?: unknown };
};

export interface ActionUpstreamResponse {
    status: number;
    headers: Record<string, string>;
    body: unknown;
}

/**
 * An HTTP call made by the action function failed. `upstream` is the provider's response.
 */
export type ActionHttpError = ApiError<'script_http_error', undefined, unknown> & {
    error: { upstream?: ActionUpstreamResponse };
};

export type ActionApiRateLimitError = ApiError<'script_api_rate_limit_error', undefined, unknown> & {
    error: { additional_properties?: { upstream_response?: ActionUpstreamResponse } };
};

export type ActionExecutionError = ActionFailureError | ActionHttpError | ActionApiRateLimitError;

export type PostPublicTriggerActionError = ApiError<'unknown_connection' | 'unknown_provider' | 'internal_server_error'> | ActionExecutionError;

export interface AsyncFunctionResponse {
    id: string;
    statusUrl: string;
}

export interface AsyncActionResponse {
    id: string;
    statusUrl: string;
}

export type GetAsyncActionResult = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'GET';
    Path: `/action/:id`;
    Params: {
        id: string;
    };
    // This endpoint can actually return any json value (not just object)
    // but ApiEndpoint definition is not flexible enough to support that.
    // TODO: fix ApiEndpoint definition to support any json value
    Success: Record<string, any>;
    Error: ActionExecutionError;
}>;

/**
 * `Success` is `any`, which makes `Reply` `any` too. Use `PostPublicTriggerAction['Errors']` to type error responses.
 */
export type PostPublicTriggerAction = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'POST';
    Path: '/action/trigger';
    Body: {
        action_name: string;
        input?: unknown;
    };
    Headers: {
        'provider-config-key': string;
        'connection-id': string;
        'x-async'?: boolean;
        'x-max-retries'?: number;
    };
    Success: any;
    Error: PostPublicTriggerActionError;
}>;

export type PostInternalInvokeFunction = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'data-plane operation' };
    Method: 'POST';
    Path: '/api/v1/functions/invoke';
    Body: {
        type: 'action' | 'sync' | 'tool';
        function_name: string;
        provider_config_key: string;
        connection_id: string;
        input?: unknown;
    };
    Querystring: { env: string };
    Success: any;
}>;

/** @deprecated Use POST /action/trigger to trigger actions and GET /records to fetch sync records instead. */
export type GetPublicV1 = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'GET';
    Path: `/v1/:path`;
    Params: any;
    Body: any;
    Querystring: any;
    Headers: {
        'provider-config-key': string;
        'connection-id': string;
    };
    Success: any;
    Error: PostPublicTriggerActionError;
}>;
