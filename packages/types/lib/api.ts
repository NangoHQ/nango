import type { EndpointAudit } from './audit-trail/event.js';
import type { RunnerOutputError } from './runner/index.js';

export interface ApiError<TCode extends string, TErrors = Error[] | ValidationError[] | undefined, TPayload = unknown> {
    error: {
        code: TCode;
        message?: string | undefined;
        errors?: TErrors;
        payload?: TPayload;
    };
}
export interface ValidationError {
    code: string;
    message: string;
    path: (string | number)[];
}

export type ResDefaultErrors =
    | ApiError<'invalid_content_type'>
    | ApiError<'not_found'>
    | ApiError<'disabled_resource'>
    | ApiError<'conflict'>
    | ApiError<'plan_limit'>
    | ApiError<'forbidden'>
    | ApiError<'invalid_query_params', ValidationError[]>
    | ApiError<'invalid_headers', ValidationError[]>
    | ApiError<'invalid_body', ValidationError[]>
    | ApiError<'invalid_uri_params', ValidationError[]>
    | ApiError<'feature_disabled'>
    | ApiError<'generic_error_support', undefined, string>
    | ApiError<'server_error'>
    | ApiError<'resource_capped'>
    | ApiError<'missing_auth_header'>
    | ApiError<'malformed_auth_header'>
    | ApiError<'unknown_account'>
    | ApiError<'unknown_connect_session_token'>
    | ApiError<'invalid_cli_version'>
    | ApiError<'invalid_permissions'>
    | ApiError<'invalid_connect_session_token_format'>
    | ApiError<'request_too_large'>
    | ApiError<'invalid_uri'>
    | ApiError<'invalid_json'>
    | ApiError<'too_many_request'>
    | ApiError<'missing_environment'>
    | ApiError<'invalid_secret_key_format'>
    | ApiError<'unhandled_plan_not_found'>;

export type EndpointMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' | 'PROPFIND' | 'REPORT';
/**
 * API Request/Response type
 */
export interface EndpointDefinition {
    Method: EndpointMethod;
    Path: string;
    Params?: Record<string, any>;
    Body?: Record<string, any>;
    Headers?: Record<string, any>;
    Querystring?: Record<string, any>;
    // eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents
    Error?: ApiError<any> | never;
    // eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents
    Success: Record<string, any> | never;
}
export interface Endpoint<T extends EndpointDefinition> {
    // ------------
    // ------------ Request
    Method: T['Method'];
    Path: T['Path'];
    /**
     * URL params
     */
    Params: T['Params'] extends Record<string, any> ? T['Params'] : never;

    /**
     * URL query string
     */
    Querystring: T['Querystring'] extends Record<string, any> ? T['Querystring'] : never;

    /**
     * Helpers: Querystring + Params
     */
    QP: (T['Params'] extends Record<string, any> ? T['Params'] : never) & (T['Querystring'] extends Record<string, any> ? T['Querystring'] : never);

    /**
     * Received body
     */
    Body: T['Body'] extends Record<string, any> ? T['Body'] : never;

    /**
     * Received headers
     */
    Headers: T['Headers'] extends Record<string, any> ? T['Headers'] : never;

    // ------------
    // ------------ Response
    /**
     * Response body for success
     */
    Success: T['Success'];

    /**
     * Response body for any error
     */
    Errors: T['Error'] extends { error: any } ? ResDefaultErrors | T['Error'] : ResDefaultErrors;

    /**
     * Response body (success + error)
     */
    Reply: ResDefaultErrors | (T['Error'] extends ApiError<any> ? T['Error'] | T['Success'] : T['Success']);
}

// Customer-facing API endpoints declare an audit policy: the audit event they record, or an explicit
// `NoAudit` opt-out. This makes audit coverage a compile-time decision — a customer endpoint cannot
// be added without consciously opting in or out. Internal service routes keep using `Endpoint`.
export interface ApiEndpointDefinition extends EndpointDefinition {
    Audit: EndpointAudit;
}
export type ApiEndpoint<T extends ApiEndpointDefinition> = Endpoint<T> & { Audit: T['Audit'] };

export interface ErrorPayload {
    type: string;
    description: string;
    payload?: RunnerOutputError['payload'];
}

export interface SyncErrorPayload extends ErrorPayload {
    additional_properties?: RunnerOutputError['additional_properties'];
}

export interface ApiTimestamps {
    created_at: string;
    updated_at: string;
}
