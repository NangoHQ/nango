import type { EndpointMethod } from '../api.js';
import type { AuthModeType, OAuthAuthorizationMethodType, OAuthBodyFormatType } from '../auth/api.js';
import type { CursorPagination, LinkPagination, OffsetPagination, RetryHeaderConfig } from '../proxy/api.js';

export interface TokenUrlObject {
    OAUTH1?: string;
    OAUTH2?: string;
    OAUTH2CC?: string;
    BASIC?: string;
    API_KEY?: string;
    CUSTOM?: string;
    APP?: string;
    NONE?: string;
}

export interface ProviderAlias {
    alias?: string;
    proxy: {
        base_url?: string;
    };
}

export interface SimplifiedJSONSchema {
    type: 'string';
    title: string;
    description: string;
    example?: string;
    pattern?: string;
    optional?: boolean;
    format?: 'hostname' | 'uri' | 'uuid' | 'email';
    order?: number;
    default_value?: string;
    hidden?: boolean;
    prefix?: string;
    suffix?: string;
    doc_section?: string;
    secret?: boolean;
    automated?: boolean;
    enum?: string[];
    // Maps a field value to a warning shown when that value is selected (e.g. discouraged enum options).
    warnings?: Record<string, string>;
    // Show/validate this field only when another field in the same `integration_config` holds `equals`.
    visible_when?: { field: string; equals: string };
}

// A `proxy.body` leaf is a string (interpolated) or a nested object of more leaves, to any depth.
export type ProxyBodyValue = string | { [key: string]: ProxyBodyValue };

// A token request param is a scalar or a nested object of more params (e.g. XML request bodies), to any depth.
export type TokenParamValue = string | number | boolean | { [key: string]: TokenParamValue };

export interface BaseProvider {
    display_name: string;
    auth_mode: AuthModeType;
    installation?: 'outbound';
    proxy?: {
        base_url: string;
        headers?: Record<string, string>;
        connection_config?: Record<string, string>;
        query?: Record<string, string>;
        body?: Record<string, ProxyBodyValue>;
        retry?: RetryHeaderConfig;
        decompress?: boolean;
        forward_headers_on_redirect?: boolean;
        paginate?: LinkPagination | CursorPagination | OffsetPagination;
        verification?: {
            method?: EndpointMethod; // Defaults to GET

            endpoints: string[];
            base_url_override?: string;
            headers?: Record<string, string>;
            data?: unknown;
        };
    };
    authorization_url?: string;
    authorization_url_skip_encode?: string[];
    authorization_url_skip_empty?: boolean;
    access_token_url?: string;
    authorization_params?: Record<string, string | boolean>;
    authorization_code_param_in_callback?: string;
    scope_separator?: string;
    default_scopes?: string[];
    token_url?: string | TokenUrlObject;
    token_url_skip_encode?: string[];
    token_params?: Record<string, TokenParamValue>;
    authorization_url_replacements?: Record<string, string>;
    redirect_uri_metadata?: string[];
    allowed_hosts?: string[]; // hosts (and subdomains) the OAuth authorization, token and refresh URLs may use
    token_response_metadata?: string[];
    webhook_response_metadata?: string[];
    authorization_code_param_in_webhook?: string;
    docs: string;
    docs_connect?: string;
    mcp_endpoint?: string;
    setup_guide_url?: string;
    token_expiration_buffer?: number; // In seconds.
    webhook_routing_script?: string;
    webhook_user_defined_secret?: boolean;
    webhook_signature_enforced?: boolean;
    webhook_allowed_query_params?: string[];
    webhook_get_verification?: boolean;
    post_connection_script?: string;
    pre_connection_deletion_script?: string;
    credentials_verification_script?: string;
    categories?: string[];
    connection_configuration?: string[];
    connection_config?: Record<string, SimplifiedJSONSchema>;
    credentials?: Record<string, SimplifiedJSONSchema>;
    integration_config?: Record<string, SimplifiedJSONSchema>;
    assertion_option?: Record<string, SimplifiedJSONSchema>; // introduce another property since these params are not stored and can only be used once for assertion generation
    authorization_url_fragment?: string;
    body_format?: OAuthBodyFormatType;
    require_client_certificate?: boolean;
    allow_unverified_https?: boolean;
    token_request_auth_method?: 'basic' | 'custom' | 'private_key_jwt' | 'none';
    available_scopes?: string[];
}

export interface ProviderOAuth2 extends BaseProvider {
    auth_mode: 'OAUTH2';

    disable_pkce?: boolean; // Defaults to false (=PKCE used) if not provided

    token_params?: Record<string, TokenParamValue> & {
        grant_type?: 'authorization_code' | 'client_credentials';
    };

    refresh_params?: Record<string, TokenParamValue> & {
        grant_type?: 'refresh_token';
    };
    authorization_method?: OAuthAuthorizationMethodType;
    alternate_access_token_response_path?: string;

    refresh_url?: string;
    expires_in_unit?: 'milliseconds';
}

export interface ProviderOAuth1 extends BaseProvider {
    auth_mode: 'OAUTH1';

    request_url: string;
    request_params?: Record<string, string>;
    request_http_method?: 'GET' | 'PUT' | 'POST'; // Defaults to POST if not provided

    token_http_method?: 'GET' | 'PUT' | 'POST'; // Defaults to POST if not provided

    signature_method: 'HMAC-SHA1' | 'RSA-SHA1' | 'PLAINTEXT';
}

// Github APP Oauth
export interface ProviderCustom extends Omit<ProviderOAuth2, 'auth_mode'> {
    auth_mode: 'CUSTOM';
    token_url: {
        OAUTH2: string;
        APP: string;
    };
}

// currently MCP supports 3 types of client registration
// https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization#client-registration-approaches
export type McpOAuth2ClientRegistration = 'dynamic' | 'static' | 'cimd';

export interface ProviderMcpOAUTH2 extends Omit<BaseProvider, 'body_format'> {
    auth_mode: 'MCP_OAUTH2';
    registration_url?: string;
    client_registration: McpOAuth2ClientRegistration;
    registration_params?: Record<string, string | string[]>;
    refresh_params?: Record<string, TokenParamValue>;
    alternate_access_token_response_path?: string;
}

export interface ProviderOAuth2CC extends BaseProvider {
    auth_mode: 'OAUTH2_CC';
    token_headers?: Record<string, string>;
    expires_in_unit?: 'milliseconds';
}

export interface ProviderMcpOAuth2Generic extends Omit<BaseProvider, 'body_format'> {
    auth_mode: 'MCP_OAUTH2_GENERIC';
    mcp_server_url?: string;
}

export interface ProviderJwt extends BaseProvider {
    auth_mode: 'JWT';
    signature: {
        protocol: 'RSA' | 'HMAC' | 'EC';
        // For HMAC only. `hex` matches legacy providers (e.g. Ghost). `utf8` uses the signing key as a UTF-8 string (e.g. Heymarket). Defaults to `hex`
        hmac_secret_encoding?: 'hex' | 'utf8';
    };
    token: {
        signing_key: string;
        expires_in_ms: number;
        header: {
            alg: string;
            typ?: string;
            kid?: string;
        };
        payload: {
            aud?: string;
            iss?: string;
            sub?: string;
            scope?: string | string[];
        };
    };
}

export interface ProviderBill extends BaseProvider {
    auth_mode: 'BILL';
}

export interface ProviderGithubApp extends BaseProvider {
    auth_mode: 'APP';
    token_url: string;
}

export interface ProviderTwoStep extends Omit<BaseProvider, 'body_format'> {
    auth_mode: 'TWO_STEP';
    signature?: {
        protocol: 'RSA';
    };
    token?: {
        signing_key: string;
        expires_in_ms: number;
        header: {
            alg: string;
            typ?: string;
            kid?: string;
        };
        payload: {
            iss?: string;
            scope?: string;
            aud?: string;
            sub?: string;
            jti?: string;
        };
    };
    token_request_method?: 'GET';
    token_headers?: Record<string, string>;
    refresh_url?: string;
    refresh_token_params?: Record<string, string>;
    refresh_token_headers?: Record<string, string>;
    token_response: {
        token: string;
        token_expiration?: string;
        token_expiration_strategy?: 'expireAt' | 'expireIn';
        refresh_token?: string;
    };
    token_response_headers?: string[];
    additional_steps?: {
        body_format?: 'json' | 'form';
        token_params?: Record<string, string>;
        token_headers?: Record<string, string>;
        token_url: string;
        token_request_method?: 'GET';
    }[];
    assertion?: {
        type?: 'saml' | 'jwt';
        key?: string;
        issuer?: string;
        // SAML assertions read this as a string (it's interpolated), JWT assertions as a number.
        lifetimeInSeconds?: number | string;
        audiences?: string | string[];
        attributes?: Record<string, string | number | boolean | (string | number | boolean)[]>;
        sessionIndex?: string;
        recipient?: string;
        nameIdentifier?: string;
        nameIdentifierFormat?: string;
        // jwt-specific
        header?: Record<string, string>;
        payload?: Record<string, string>;
        singleUse?: boolean;
    };
    assertion_option?: Record<string, SimplifiedJSONSchema>;
    token_expires_in_ms?: number;
    proxy_header_authorization?: string;
    body_format?: 'xml' | 'json' | 'form';
}

export interface ProviderSignature extends BaseProvider {
    auth_mode: 'SIGNATURE';
    signature: {
        protocol: 'WSSE';
    };
    token: {
        expires_in_ms: number;
    };
}

export interface ProviderAwsSigV4 extends BaseProvider {
    auth_mode: 'AWS_SIGV4';
}

export interface ProviderApiKey extends BaseProvider {
    auth_mode: 'API_KEY';
}

export interface ProviderInstallPlugin extends BaseProvider {
    auth_mode: 'INSTALL_PLUGIN';
    auth_type: 'BASIC';
}

export type Provider =
    | BaseProvider
    | ProviderOAuth1
    | ProviderOAuth2
    | ProviderOAuth2CC
    | ProviderJwt
    | ProviderTwoStep
    | ProviderSignature
    | ProviderAwsSigV4
    | ProviderApiKey
    | ProviderBill
    | ProviderGithubApp
    | ProviderCustom
    | ProviderMcpOAUTH2
    | ProviderMcpOAuth2Generic
    | ProviderInstallPlugin;

export type RefreshableProvider = ProviderTwoStep | ProviderJwt | ProviderSignature | ProviderOAuth2 | ProviderMcpOAuth2Generic | ProviderAwsSigV4; // TODO: fix this type
export type TestableProvider = ProviderApiKey; // TODO: fix this type
