import type { ApiEndpoint, ApiError } from '../api.js';
import type { ProxyErrorCode } from './api.js';

/**
 * Errors from the provider are passed through with the provider's status and body, and are not typed here.
 * `Success` is `any`, which makes `Reply` `any` too. Use `AllPublicProxy['Errors']` to type Nango's error responses.
 */
export type AllPublicProxy = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'GET';
    Path: `/proxy/:anyPath`;
    Params: any;
    Body: any;
    Querystring: any;
    Headers: {
        'connection-id': string;
        'provider-config-key': string;
        retries?: number | undefined;
        'base-url-override'?: string | undefined;
        decompress?: string | undefined;
        'retry-on'?: string | undefined;
        'forward-headers-on-redirect'?: string | undefined;
        'nango-activity-log-id'?: string | undefined;
        'nango-is-sync'?: string | undefined;
        'nango-is-dry-run'?: string | undefined;
    };
    Success: any;
    Error: ApiError<'unknown_provider_config' | 'connection_refresh_backoff' | 'unsupported_content_type' | ProxyErrorCode>;
}>;
