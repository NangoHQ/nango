import type { ApiEndpoint, ApiError } from '../api.js';
import type { ProxyErrorCode } from './api.js';

/**
 * Use `AllPublicProxy['Errors']` to type Nango's error responses.
 * Errors from the external API keep the external API's status and body, and are not typed here.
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
