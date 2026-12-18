import type { ApiEndpoint, ApiError } from '../api.js';

export type PostPublicWebhook = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'POST';
    Path: '/webhook/:environmentUuid/:providerConfigKey';
    Params: {
        environmentUuid: string;
        providerConfigKey: string;
    };
    Error:
        | ApiError<'unknown_environment'>
        | ApiError<'unknown_provider_config'>
        | ApiError<'unknown_plan'>
        | ApiError<'method_not_allowed'>
        | ApiError<'account_suspended'>;
    Success: any;
}>;
