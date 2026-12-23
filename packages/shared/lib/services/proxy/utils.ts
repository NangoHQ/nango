import https from 'https';
import * as crypto from 'node:crypto';

import FormData from 'form-data';
import OAuth from 'oauth-1.0a';

import { assertSafeOutboundUrlSync, getSafeHttpAgents, getSafeLookup } from '@nangohq/egress';
import { Err, isBaseUrlOverrideDenied, Ok, SIGNATURE_METHOD } from '@nangohq/utils';

import {
    connectionCopyWithParsedConnectionConfig,
    formatPem,
    getStableInterpolationReplacers,
    interpolateIfNeeded,
    interpolateProxyUrlParts
} from '../../utils/utils.js';
import { getProvider } from '../providers.js';
import { signAwsSigV4Request } from './aws-sigv4.js';
import { buildUnverifiedHttpsAgent } from './outbound-policy.js';
import { interpolateProxyTemplate } from './telemetry.js';

import type { ProxyTracking } from './telemetry.js';
import type { OutboundUrlPolicy } from '@nangohq/egress';
import type {
    ApplicationConstructedProxyConfiguration,
    BasicApiCredentials,
    ConnectionForProxy,
    HTTP_METHOD,
    IntegrationConfigForProxy,
    InternalProxyConfiguration,
    OAuth2ClientCredentials,
    ProviderOAuth1,
    ProxyBodyValue,
    ProxyErrorCode,
    UserProvidedProxyConfiguration
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { AxiosRequestConfig } from 'axios';

export interface RetryReason {
    retry: boolean;
    reason: string;
    wait?: number;
}

export class ProxyError extends Error {
    code: ProxyErrorCode;
    constructor(code: ProxyErrorCode, message?: string, cause?: unknown) {
        super(message || code, { cause });
        this.code = code;
    }
}

// PROPFIND/REPORT (WebDAV/CalDAV, e.g. Apple Calendar) are body-bearing like POST/PUT/PATCH/DELETE --
// without this, the XML request body would be silently dropped for those methods.
const methodDataAllowed = ['POST', 'PUT', 'PATCH', 'DELETE', 'PROPFIND', 'REPORT'];
const providedHeaders: Lowercase<string>[] = ['user-agent'];

/**
 * Absolute URL for the upcoming redirect request, from Node `follow-redirects` options
 * (after `spreadUrlObject`, `href` is set).
 */
export function absoluteUrlFromRedirectRequestOptions(options: Record<string, unknown>): string | null {
    if (typeof options['href'] === 'string' && options['href'].length > 0) {
        return options['href'];
    }
    const protocol = typeof options['protocol'] === 'string' ? options['protocol'] : '';
    const host =
        typeof options['host'] === 'string'
            ? options['host']
            : typeof options['hostname'] === 'string'
              ? `${options['hostname']}${typeof options['port'] === 'number' && options['port'] ? `:${options['port']}` : ''}`
              : '';
    const path = typeof options['path'] === 'string' ? options['path'] : '/';
    if (!protocol || !host) {
        return null;
    }
    return `${protocol}//${host}${path.startsWith('/') ? path : `/${path}`}`;
}

export function getAxiosConfiguration({
    proxyConfig,
    connection,
    integrationConfig,
    outboundPolicy,
    tracking
}: {
    proxyConfig: ApplicationConstructedProxyConfiguration;
    connection: ConnectionForProxy;
    integrationConfig?: IntegrationConfigForProxy | undefined;
    outboundPolicy?: OutboundUrlPolicy | undefined;
    tracking?: ProxyTracking | undefined;
}): AxiosRequestConfig {
    if (proxyConfig.provider.integration_config) {
        proxyConfig = deriveIntegrationConfigProxy({ proxyConfig, integrationConfig });
    }

    const url = buildProxyURL({ config: proxyConfig, connection, tracking });
    if (proxyConfig.validateProxyRequestUrl) {
        proxyConfig.validateProxyRequestUrl({
            absoluteUrl: url,
            proxyConfig,
            connection,
            ...(integrationConfig !== undefined ? { integrationConfig } : {})
        });
    }
    if (outboundPolicy) {
        assertSafeOutboundUrlSync(url, outboundPolicy, { context: 'proxy' });
    }
    // Merge proxy.body into proxyConfig.data before building headers so that any
    // body-signing headers (e.g. HMAC, AWS SigV4) are computed against the final body.
    const injectedBody = buildProxyBody({ config: proxyConfig, connection, tracking });
    if (injectedBody && methodDataAllowed.includes(proxyConfig.method)) {
        proxyConfig = { ...proxyConfig, data: mergeInjectedBody(proxyConfig.data, injectedBody) };
    }

    const headers = buildProxyHeaders({ config: proxyConfig, url, connection, integrationConfig });

    const axiosConfig: AxiosRequestConfig = {
        method: proxyConfig.method,
        url,
        headers
    };

    const shouldForward = proxyConfig.forwardHeadersOnRedirect ?? proxyConfig.provider.proxy?.forward_headers_on_redirect ?? false;

    axiosConfig.beforeRedirect = (options: Record<string, any>, _responseDetails, _requestDetails) => {
        const absolute = absoluteUrlFromRedirectRequestOptions(options);
        if (proxyConfig.validateProxyRedirectUrl && absolute) {
            proxyConfig.validateProxyRedirectUrl(absolute);
        }
        // Block redirect hops to blocked IP literals / denied hosts; hostname rebinding is caught by the safe agent.
        if (outboundPolicy && absolute) {
            assertSafeOutboundUrlSync(absolute, outboundPolicy, { context: 'redirect' });
        }
        if (shouldForward) {
            Object.keys(headers).forEach((key) => {
                if (headers[key]) {
                    options['headers'][key] = headers[key];
                }
            });
        }
    };

    if (proxyConfig.responseType) {
        axiosConfig.responseType = proxyConfig.responseType;
    }

    if (proxyConfig.data && methodDataAllowed.includes(proxyConfig.method)) {
        axiosConfig.data = proxyConfig.data;
    }

    if (proxyConfig.decompress || proxyConfig.provider.proxy?.decompress === true) {
        axiosConfig.decompress = true;
    }

    if (proxyConfig.provider.require_client_certificate) {
        const { client_certificate, client_private_key } = connection.credentials as OAuth2ClientCredentials;

        if (client_certificate && client_private_key) {
            try {
                const cert = formatPem(client_certificate, 'CERTIFICATE');
                const key = formatPem(client_private_key, 'PRIVATE KEY');

                if (
                    !/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----\n?$/.test(cert) ||
                    !/^-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----\n?$/.test(key)
                ) {
                    throw new ProxyError(
                        'invalid_certificate_or_key_format',
                        'Certificate and private key must be in PEM format with proper BEGIN/END boundaries'
                    );
                }

                const agent = new https.Agent({
                    cert,
                    key,
                    rejectUnauthorized: false,
                    ...(outboundPolicy ? { lookup: getSafeLookup(outboundPolicy) } : {})
                });

                axiosConfig.httpAgent = agent;
                axiosConfig.httpsAgent = agent;
            } catch (err: any) {
                throw new ProxyError(
                    'invalid_certificate_or_key_format',
                    `Certificate and private key must be in PEM format with proper BEGIN/END boundaries: ${err}`
                );
            }
        }
    }

    if (
        proxyConfig.provider.allow_unverified_https &&
        // connection_config, not the provider template, so this is opt-in per connection, not for the whole integration
        connection.connection_config?.['allowSelfSignedCert'] === 'true' &&
        !axiosConfig.httpAgent &&
        !axiosConfig.httpsAgent &&
        outboundPolicy
    ) {
        axiosConfig.httpsAgent = buildUnverifiedHttpsAgent({ policy: outboundPolicy, allowSelfSignedCert: true });
        axiosConfig.httpAgent = getSafeHttpAgents(outboundPolicy).httpAgent;
    }

    if (outboundPolicy) {
        axiosConfig.maxRedirects = outboundPolicy.maxRedirects;
        if (!axiosConfig.httpAgent && !axiosConfig.httpsAgent) {
            const agents = getSafeHttpAgents(outboundPolicy);
            axiosConfig.httpAgent = agents.httpAgent;
            axiosConfig.httpsAgent = agents.httpsAgent;
        }
    }

    return axiosConfig;
}

export function getProxyConfiguration({
    externalConfig,
    internalConfig
}: {
    externalConfig: ApplicationConstructedProxyConfiguration | UserProvidedProxyConfiguration;
    internalConfig: InternalProxyConfiguration;
}): Result<ApplicationConstructedProxyConfiguration, ProxyError> {
    const {
        endpoint: passedEndpoint,
        providerConfigKey,
        method,
        retries,
        headers,
        baseUrlOverride,
        retryOn,
        forwardHeadersOnRedirect,
        validateProxyRequestUrl,
        validateProxyRedirectUrl
    } = externalConfig;
    const { providerName } = internalConfig;
    let data = externalConfig.data;

    if (!passedEndpoint && !baseUrlOverride) {
        return Err(new ProxyError('missing_api_url'));
    }
    if (!providerConfigKey) {
        return Err(new ProxyError('missing_provider'));
    }

    let endpoint = passedEndpoint;

    const provider = getProvider(providerName);
    if (!provider) {
        return Err(new ProxyError('unknown_provider'));
    }

    const isAwsSigV4 = provider.auth_mode === 'AWS_SIGV4';

    if (!provider || ((!provider.proxy || !provider.proxy.base_url) && !baseUrlOverride && !isAwsSigV4)) {
        return Err(new ProxyError('unsupported_provider'));
    }

    if (!baseUrlOverride && provider.proxy?.base_url && endpoint.includes(provider.proxy.base_url)) {
        endpoint = endpoint.replace(provider.proxy.base_url, '');
    }

    const headersCleaned: Record<string, string> = {};
    if (headers) {
        for (const [key, value] of Object.entries(headers)) {
            headersCleaned[key.toLocaleLowerCase()] = value;
        }
    }

    if (headersCleaned['content-type'] === 'multipart/form-data') {
        const formData = new FormData();

        Object.keys(data as any).forEach((key) => {
            formData.append(key, (data as any)[key]);
        });
        for (const file of externalConfig.files || []) {
            formData.append(file.fieldname, file.buffer, {
                filename: file.originalname,
                contentType: file.mimetype
            });
        }

        data = formData;
    }

    const configBody: ApplicationConstructedProxyConfiguration = {
        endpoint,
        method: method ? (method.toUpperCase() as HTTP_METHOD) : 'GET',
        provider,
        providerName,
        providerConfigKey,
        ...(internalConfig.monitoringContext ? { monitoringContext: internalConfig.monitoringContext } : {}),
        headers: headersCleaned,
        data,
        retries: retries || 0,
        baseUrlOverride: baseUrlOverride as string,
        // decompress is used only when the call is truly a proxy call
        // Coming from a flow it is not a proxy call since the worker
        // makes the request so we don't allow an override in that case
        decompress: externalConfig.decompress === 'true' || externalConfig.decompress === true,
        params: externalConfig.params as Record<string, string>, // TODO: fix this
        responseType: externalConfig.responseType,
        retryOn: retryOn && Array.isArray(retryOn) ? retryOn.map(Number) : null,
        ...(forwardHeadersOnRedirect !== undefined ? { forwardHeadersOnRedirect } : {}),
        ...(validateProxyRequestUrl !== undefined ? { validateProxyRequestUrl } : {}),
        ...(validateProxyRedirectUrl !== undefined ? { validateProxyRedirectUrl } : {})
    };

    return Ok(configBody);
}

/**
 * For providers that expose a customer-configurable `integration_config` schema (e.g. `private-api-generic`),
 * the API-key injection is configured per-integration and stored in the integration's `custom` field rather than
 * statically in providers.yaml. This derives an effective proxy config (base_url + a single header/query entry)
 * from that per-integration config so the existing header/query interpolation can inject the key.
 *
 * The `valueTemplate` (e.g. `Api-Key ${apiKey}`) is interpolated downstream against the connection credentials,
 * where `${apiKey}` resolves to the stored API key.
 */
export function deriveIntegrationConfigProxy({
    proxyConfig,
    integrationConfig
}: {
    proxyConfig: ApplicationConstructedProxyConfiguration;
    integrationConfig?: IntegrationConfigForProxy | undefined;
}): ApplicationConstructedProxyConfiguration {
    const provider = proxyConfig.provider;
    const custom = integrationConfig?.custom;

    // Only providers that declare `integration_config` opt into per-integration proxy injection.
    if (!provider.integration_config || !custom || !custom['keyName']) {
        return proxyConfig;
    }

    const placement = custom['keyPlacement'] || 'header';
    const keyName = custom['keyName'];
    const valueTemplate = custom['valueTemplate'] || '${apiKey}';
    const baseUrl = custom['baseUrl'];

    const baseProxy = provider.proxy ?? { base_url: '' };
    const proxy = {
        ...baseProxy,
        base_url: baseUrl || baseProxy.base_url,
        headers: { ...baseProxy.headers },
        query: { ...baseProxy.query }
    };

    if (placement === 'query') {
        proxy.query[keyName] = valueTemplate;
    } else {
        // HTTP header names are case-insensitive; lowercase to match the providers.yaml convention.
        proxy.headers[keyName.toLowerCase()] = valueTemplate;
    }

    return {
        ...proxyConfig,
        provider: { ...provider, proxy }
    };
}

/**
 * Whether the outbound proxy URL is steered by a configurable override (SDK/header override,
 * integration custom base URL, or AWS SigV4 per-connection base_url) rather than only the provider default.
 */
export function proxyUsesConfigurableBaseUrlOverride({
    proxyConfig,
    connection,
    integrationConfig
}: {
    proxyConfig: ApplicationConstructedProxyConfiguration;
    connection: ConnectionForProxy;
    integrationConfig?: IntegrationConfigForProxy;
}): boolean {
    if (proxyConfig.baseUrlOverride) {
        return true;
    }

    if (connection.credentials.type === 'AWS_SIGV4') {
        const connectionBaseUrl = connection.connection_config?.['base_url'] as string | undefined;
        if (connectionBaseUrl) {
            return true;
        }
    }

    if (proxyConfig.provider.integration_config && integrationConfig?.custom?.['baseUrl']) {
        return true;
    }

    return false;
}

export function enforceProxyOutboundUrlPolicy({
    absoluteUrl,
    proxyConfig,
    connection,
    integrationConfig,
    overrideEnabled,
    denylist
}: {
    absoluteUrl: string;
    proxyConfig: ApplicationConstructedProxyConfiguration;
    connection: ConnectionForProxy;
    integrationConfig?: IntegrationConfigForProxy;
    overrideEnabled: boolean;
    denylist: Set<string>;
}): void {
    if (
        !overrideEnabled &&
        proxyUsesConfigurableBaseUrlOverride({
            proxyConfig,
            connection,
            ...(integrationConfig !== undefined ? { integrationConfig } : {})
        })
    ) {
        throw new ProxyError('base_url_override_disabled', 'Base URL override is disabled by server configuration.');
    }

    if (denylist.size > 0 && isBaseUrlOverrideDenied(absoluteUrl, denylist)) {
        throw new ProxyError('base_url_override_not_allowed', 'This base URL override is not allowed by server configuration.');
    }
}

/**
 * For environments that turned base URL overrides off. Only an override passed with the request is checked, so an
 * integration's custom base URL and an AWS connection's `base_url` keep working. An override on the integration's own
 * origin is allowed, because link pagination passes the origin of each next link.
 */
export function enforceSameOriginBaseUrlOverride({
    absoluteUrl,
    proxyConfig,
    connection
}: {
    absoluteUrl: string;
    proxyConfig: ApplicationConstructedProxyConfiguration;
    connection: ConnectionForProxy;
}): void {
    if (!proxyConfig.baseUrlOverride) {
        return;
    }

    const { params: _params, ...config } = proxyConfig;
    let defaultOrigin: string | undefined;
    try {
        defaultOrigin = new URL(buildProxyURL({ config: { ...config, endpoint: '', baseUrlOverride: undefined }, connection })).origin;
    } catch {
        // The integration has no usable base URL of its own, so there is no origin the override could match.
    }

    if (!defaultOrigin || new URL(absoluteUrl).origin !== defaultOrigin) {
        throw new ProxyError(
            'base_url_override_disabled',
            "Base URL override is disabled for this environment. Requests can only be sent to the integration's own base URL. You can change this in the environment settings."
        );
    }
}

// Zoho hosts follow <service>.zoho.<extension>, but Canada's are <service>.zohocloud.ca
// (e.g. desk.zohocloud.ca), and <service>.zoho.ca doesn't serve the API.
function applyProxyHostOverrides(base: string): string {
    let host: string;
    try {
        host = new URL(base).host;
    } catch {
        return base;
    }
    if (!host.endsWith('.zoho.ca')) {
        return base;
    }
    return base.replace(`//${host}`, `//${host.slice(0, -'.zoho.ca'.length)}.zohocloud.ca`);
}

/**
 * Strip the base from an absolute endpoint that starts with it, so it isn't duplicated.
 * Only strips at a real boundary — end of string, or the next char is a path/query/fragment delimiter — so a
 * different host that merely shares the prefix (e.g. https://api.example.com.evil.com) isn't wrongly rewritten.
 */
function stripBasePrefix(endpoint: string, base: string): string {
    if (!endpoint.startsWith(base)) {
        return endpoint;
    }
    const rest = endpoint.slice(base.length);
    if (rest === '' || rest[0] === '/' || rest[0] === '?' || rest[0] === '#') {
        return rest.replace(/^\/+/, '');
    }
    return endpoint;
}

/**
 * Construct URL
 */
export function buildProxyURL({
    config,
    connection,
    tracking
}: {
    config: ApplicationConstructedProxyConfiguration;
    connection: ConnectionForProxy;
    tracking?: ProxyTracking | undefined;
}) {
    const { provider: { proxy: { base_url: templateApiBase } = {} } = {}, endpoint: apiEndpoint } = config;

    let apiBase = config.baseUrlOverride || templateApiBase;

    // AWS SigV4 allows a per-connection base_url override for non-standard endpoints (S3, API Gateway,
    // GovCloud, FIPS). It wins over the provider's templated base_url, but NOT over an explicit
    // config.baseUrlOverride — credential verification sets that to the regional STS URL and must not be
    // redirected to the connection's endpoint.
    if (!config.baseUrlOverride && connection.credentials.type === 'AWS_SIGV4') {
        const connectionBaseUrl = connection.connection_config?.['base_url'] as string | undefined;
        if (connectionBaseUrl) {
            apiBase = connectionBaseUrl;
        }
    }

    if (apiBase && apiBase?.includes('${') && apiBase?.includes('||')) {
        const connectionConfig = connection.connection_config;
        const splitApiBase = apiBase.split(/\s*\|\|\s*/);

        const keyMatch = apiBase.match(/connectionConfig\.(\w+)/);
        const index = keyMatch && keyMatch[1] && connectionConfig[keyMatch[1]] ? 0 : 1;
        apiBase = splitApiBase[index]?.trim();
    }

    const normalizedBase = apiBase?.endsWith('/') ? apiBase.slice(0, -1) : apiBase;
    let normalizedEndpoint = apiEndpoint.replace(/^\/+/, '');

    // If the endpoint is absolute and starts with the effective base, strip the base to avoid duplicating it.
    // A templated base (e.g. https://desk.zoho.${connectionConfig.extension}/api) can only be matched once it's resolved, below.
    if (normalizedBase && !normalizedBase.includes('${')) {
        normalizedEndpoint = stripBasePrefix(normalizedEndpoint, normalizedBase);
    }

    const baseFormatted = interpolateProxyUrlParts(normalizedBase);
    const endpointFormatted = normalizedEndpoint ? interpolateProxyUrlParts(normalizedEndpoint) : '';

    const replacers = {
        ...(connectionCopyWithParsedConnectionConfig(connection) as unknown as Record<string, string>),
        ...connection.credentials
    };
    // Resolve the base independently: a fallback in the caller's endpoint must never discard it.
    const resolvedBase = baseFormatted
        ? config.baseUrlOverride
            ? interpolateProxyTemplate(baseFormatted, replacers, config, connection, 'caller_base_url_override', tracking)
            : applyProxyHostOverrides(interpolateIfNeeded(baseFormatted, replacers))
        : '';
    let resolvedEndpoint = endpointFormatted ? interpolateProxyTemplate(endpointFormatted, replacers, config, connection, 'caller_endpoint', tracking) : '';
    if (resolvedBase && normalizedBase?.includes('${')) {
        resolvedEndpoint = stripBasePrefix(resolvedEndpoint, resolvedBase);
    }
    const fullEndpoint = [resolvedBase, resolvedEndpoint].filter(Boolean).join('/');

    let url = new URL(fullEndpoint);
    if (!resolvedBase || url.origin !== new URL(resolvedBase).origin) {
        throw new ProxyError('invalid_proxy_url', 'Proxy request URL must match the configured base URL origin.');
    }
    if (config.params) {
        if (typeof config.params === 'string') {
            if (fullEndpoint.includes('?')) {
                throw new ProxyError('invalid_query_params', 'Can not set query params in endpoint and in params');
            }
            url = new URL(`${fullEndpoint}${config.params.startsWith('?') ? config.params : `?${config.params}`}`);
        } else {
            for (const [k, v] of Object.entries(config.params)) {
                url.searchParams.set(k, v as string);
            }
        }
    }

    if (config.provider?.proxy?.query) {
        const creds = connection.credentials;
        let accessToken = '';
        if (creds.type === 'OAUTH2') {
            accessToken = creds.access_token || '';
        } else if ('token' in creds && typeof creds.token === 'string') {
            accessToken = creds.token;
        }
        const replacers = {
            accessToken,
            connectionConfig: connection.connection_config,
            credentials: creds,
            ...(creds as unknown as Record<string, string>)
        };
        for (const [key, value] of Object.entries(config.provider.proxy.query)) {
            if (typeof value !== 'string') {
                continue;
            }
            const interpolated = interpolateProxyTemplate(value, replacers, config, connection, 'provider_query', tracking);
            if (!interpolated.includes('${')) {
                url.searchParams.set(key, interpolated);
            }
        }
    }
    return url.toString();
}

export function buildProxyBody({
    config,
    connection,
    tracking
}: {
    config: ApplicationConstructedProxyConfiguration;
    connection: ConnectionForProxy;
    tracking?: ProxyTracking | undefined;
}): Record<string, ProxyBodyValue> | null {
    if (!config.provider?.proxy?.body) {
        return null;
    }

    const replacers = {
        connectionConfig: connection.connection_config,
        credentials: connection.credentials,
        ...(connection.credentials as unknown as Record<string, string>)
    };

    // Recurses through arbitrarily nested proxy.body maps, interpolating string leaves and dropping
    // (at any depth) any leaf whose placeholder didn't resolve, and any object left empty as a result.
    const buildValue = (value: unknown): ProxyBodyValue | null => {
        if (typeof value === 'string') {
            const interpolated = interpolateProxyTemplate(value, replacers, config, connection, 'provider_body', tracking);
            return interpolated.includes('${') ? null : interpolated;
        }

        if (!isPlainObject(value)) {
            return null;
        }

        const nested: Record<string, ProxyBodyValue> = {};
        for (const [nestedKey, nestedValue] of Object.entries(value)) {
            const built = buildValue(nestedValue);
            if (built !== null) {
                nested[nestedKey] = built;
            }
        }
        return Object.keys(nested).length > 0 ? nested : null;
    };

    const body: Record<string, ProxyBodyValue> = {};
    for (const [key, value] of Object.entries(config.provider.proxy.body)) {
        const built = buildValue(value);
        if (built !== null) {
            body[key] = built;
        }
    }

    return Object.keys(body).length > 0 ? body : null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return (
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        !Buffer.isBuffer(value) &&
        !(value instanceof FormData) &&
        !(value instanceof URLSearchParams)
    );
}

function appendInjectedEntry(append: (key: string, value: string) => void, key: string, value: ProxyBodyValue): void {
    if (typeof value === 'string') {
        append(key, value);
        return;
    }
    for (const [nestedKey, nestedValue] of Object.entries(value)) {
        appendInjectedEntry(append, `${key}[${nestedKey}]`, nestedValue);
    }
}

function mergeInjectedBody(existing: unknown, injected: Record<string, ProxyBodyValue>): unknown {
    if (!existing) return injected;
    if (isPlainObject(existing)) return { ...existing, ...injected };
    if (existing instanceof FormData) {
        for (const [key, value] of Object.entries(injected)) {
            appendInjectedEntry((k, v) => existing.append(k, v), key, value);
        }
        return existing;
    }
    if (existing instanceof URLSearchParams) {
        for (const [key, value] of Object.entries(injected)) {
            appendInjectedEntry((k, v) => existing.append(k, v), key, value);
        }
        return existing;
    }
    return existing;
}

function getRawBody(method: string, data: unknown): string {
    if (!['POST', 'PUT', 'PATCH'].includes(method) || !data) return '';
    if (typeof data === 'string') return data.startsWith('?') ? data.slice(1) : data;
    if (Buffer.isBuffer(data)) return data.toString('utf8');
    if (data instanceof URLSearchParams) return data.toString();
    if (typeof data === 'object' && !(data instanceof FormData)) {
        try {
            return JSON.stringify(data);
        } catch {
            return '';
        }
    }
    return '';
}

// builds the canonical parameter string as required by the Duo API request signing spec.
// https://duo.com/docs/authapi#authentication
export function buildCanonicalParams(method: string, data: unknown, queryString: string): string {
    const encode = (s: string) =>
        encodeURIComponent(s)
            .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
            .replace(/%[0-9a-f]{2}/g, (m) => m.toUpperCase());

    const safeDecodeURIComponent = (s: string): string => {
        try {
            return decodeURIComponent(s);
        } catch {
            return s;
        }
    };

    const fromQueryString = (qs: string) =>
        qs
            .split('&')
            .filter(Boolean)
            .map((pair) => {
                const i = pair.indexOf('=');
                return {
                    k: safeDecodeURIComponent((i === -1 ? pair : pair.slice(0, i)).replace(/\+/g, '%20')),
                    v: safeDecodeURIComponent((i === -1 ? '' : pair.slice(i + 1)).replace(/\+/g, '%20'))
                };
            })
            .sort((a, b) => a.k.localeCompare(b.k))
            .map(({ k, v }) => `${encode(k)}=${encode(v)}`)
            .join('&');

    const isBodyMethod = ['POST', 'PUT', 'PATCH'].includes(method);

    if (isBodyMethod) {
        if (!data) return '';
        if (Buffer.isBuffer(data)) return fromQueryString(data.toString('utf8'));
        if (typeof data === 'string') return fromQueryString(data.startsWith('?') ? data.slice(1) : data);
        if (data instanceof URLSearchParams) return fromQueryString(data.toString());
        if (typeof data !== 'object' || data instanceof FormData) return '';
        return Object.entries(data as Record<string, unknown>)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `${encode(k)}=${encode(String(v))}`)
            .join('&');
    }

    return queryString ? fromQueryString(queryString) : '';
}

/**
 * Build Headers for proxy
 */
export function buildProxyHeaders({
    config,
    url,
    connection,
    integrationConfig
}: {
    config: ApplicationConstructedProxyConfiguration;
    url: string;
    connection: ConnectionForProxy;
    integrationConfig?: IntegrationConfigForProxy | undefined;
}): Record<string, string> {
    let headers: Record<Lowercase<string>, string> = {};

    switch (connection.credentials.type) {
        case 'BASIC': {
            headers['authorization'] = `Basic ${Buffer.from(`${connection.credentials.username}:${connection.credentials.password ?? ''}`).toString('base64')}`;
            break;
        }
        case 'OAUTH2':
        case 'APP': {
            headers['authorization'] = `Bearer ${connection.credentials.access_token}`;
            break;
        }
        case 'API_KEY': {
            // A lot of API_KEY provider have a dedicated header so we can't assume a default
            break;
        }
        case 'OAUTH2_CC':
        case 'SIGNATURE':
        case 'JWT': {
            headers['authorization'] = `Bearer ${connection.credentials.token}`;
            break;
        }
        case 'TWO_STEP': {
            // For TWO_STEP, check if custom headers will handle authorization
            // Only set default Bearer if no custom authorization header is configured
            const hasCustomAuthHeader =
                'proxy' in config.provider &&
                'headers' in config.provider.proxy &&
                // ${credentials._cookies} = session-cookie auth (e.g. SAP B1); ${accessToken} = explicit bearer override
                Object.entries(config.provider.proxy.headers).some(
                    ([key, header]) =>
                        (key.toLowerCase() === 'cookie' && typeof header === 'string' && header.includes('${credentials._cookies}')) ||
                        (typeof header === 'string' && header.includes('${accessToken}'))
                );

            if (!hasCustomAuthHeader) {
                headers['authorization'] = `Bearer ${connection.credentials.token}`;
            }
            break;
        }
        case 'TBA': {
            const credentials = connection.credentials;
            const consumerKey: string = credentials.config_override?.client_id || connection.connection_config['oauth_client_id'];
            const consumerSecret: string = credentials.config_override?.client_secret || connection.connection_config['oauth_client_secret'];
            const accessToken = credentials['token_id'];
            const accessTokenSecret = credentials['token_secret'];

            const oauth = new OAuth({
                consumer: { key: consumerKey, secret: consumerSecret },
                signature_method: SIGNATURE_METHOD,
                hash_function(baseString: string, key: string) {
                    return crypto.createHmac('sha256', key).update(baseString).digest('base64');
                }
            });

            const requestData = {
                url,
                method: config.method
            };

            const token = {
                key: accessToken,
                secret: accessTokenSecret
            };

            const authHeaders = oauth.toHeader(oauth.authorize(requestData, token));

            // splice in the realm into the header
            let realm = connection.connection_config['accountId'];
            realm = realm.replace('-', '_').toUpperCase();

            headers['authorization'] = authHeaders.Authorization.replace('OAuth ', `OAuth realm="${realm}", `);
            break;
        }
        case 'CUSTOM':
        case undefined:
        case 'BILL': {
            break;
        }
        case 'AWS_SIGV4': {
            // Defer signing until after provider- and caller-supplied headers are merged below,
            // so headers like x-amz-target are included in the canonical request's SignedHeaders.
            break;
        }
        case 'OAUTH1': {
            const credentials = connection.credentials;
            const consumerKey = integrationConfig?.oauth_client_id;
            const consumerSecret = integrationConfig?.oauth_client_secret;

            if (!consumerKey || !consumerSecret) {
                throw new ProxyError('unsupported_auth', 'OAuth1 requires oauth_client_id and oauth_client_secret in integration config');
            }

            const accessToken = credentials.oauth_token;
            const accessTokenSecret = credentials.oauth_token_secret;

            const oauth = new OAuth({
                consumer: { key: consumerKey, secret: consumerSecret },
                signature_method: config.provider ? (config.provider as ProviderOAuth1).signature_method : SIGNATURE_METHOD,
                hash_function(baseString: string, key: string) {
                    return crypto.createHmac('sha1', key).update(baseString).digest('base64');
                }
            });

            const requestData = {
                url,
                method: config.method
            };

            const token = { key: accessToken, secret: accessTokenSecret };

            const authHeaders = oauth.toHeader(oauth.authorize(requestData, token));

            headers['authorization'] = authHeaders.Authorization;
            break;
        }
        default: {
            throw new ProxyError('unsupported_auth', `Auth "${(connection.credentials as any).type}" is not supported`);
        }
    }

    // Custom headers handling
    if ('proxy' in config.provider && 'headers' in config.provider.proxy) {
        const headerValues = Object.values(config.provider.proxy.headers).filter((v): v is string => typeof v === 'string');
        const stableReplacers = getStableInterpolationReplacers(headerValues);

        const parsedUrl = new URL(url);
        const endpointPath = parsedUrl.pathname;
        const endpointQuery = parsedUrl.search.slice(1);
        const contentTypeHeader = Object.entries(config.headers ?? {}).find(([k]) => k.toLowerCase() === 'content-type');
        const contentType = contentTypeHeader ? String(contentTypeHeader[1]) : '';

        // These exist for Duo's signing spec; only compute them when a header template actually
        // uses them, since `params` parses the body as query-string-shaped and can throw otherwise.
        const needsCanonicalParams = headerValues.some((value) => value.includes('${awsSigV4('));
        const usesReplacer = (name: string) => needsCanonicalParams || headerValues.some((value) => value.includes(`\${${name}}`));
        const baseReplacers = {
            endpoint: config.endpoint,
            host: parsedUrl.host,
            path: endpointPath,
            query: endpointQuery,
            ...(usesReplacer('params') && { params: buildCanonicalParams(config.method, config.data, endpointQuery) }),
            ...(usesReplacer('urlCanonicalParams') && { urlCanonicalParams: buildCanonicalParams('GET', undefined, endpointQuery) }),
            ...(usesReplacer('bodyCanonicalParams') && { bodyCanonicalParams: getRawBody(config.method, config.data) }),
            contentType
        };
        for (const [key, value] of Object.entries(config.provider.proxy.headers) as [Lowercase<string>, string][]) {
            if (value.includes('connectionConfig')) {
                const interpolated = interpolateIfNeeded(value, {
                    connectionConfig: connection.connection_config,
                    credentials: connection.credentials,
                    ...(connection.credentials as Record<string, string>),
                    method: config.method,
                    ...stableReplacers,
                    ...baseReplacers
                });
                const templatePlaceholders = value.match(/\$\{[^{}]*\}/g) ?? [];
                const hasUnresolvedPlaceholder = templatePlaceholders.some((placeholder) => interpolated.includes(placeholder));
                if (interpolated && !hasUnresolvedPlaceholder) {
                    headers[key] = interpolated;
                }
                continue;
            }

            switch (connection.credentials.type) {
                case 'OAUTH2': {
                    headers[key] = interpolateIfNeeded(value, {
                        accessToken: connection.credentials.access_token,
                        clientId: integrationConfig?.oauth_client_id || '',
                        clientSecret: integrationConfig?.oauth_client_secret || ''
                    });
                    break;
                }
                case 'JWT':
                case 'OAUTH2_CC':
                case 'SIGNATURE': {
                    headers[key] = interpolateIfNeeded(value, { accessToken: connection.credentials.token || '' });
                    break;
                }
                case 'TWO_STEP': {
                    headers[key] = interpolateIfNeeded(value, {
                        accessToken: connection.credentials.token || '',
                        credentials: connection.credentials,
                        ...stableReplacers,
                        ...baseReplacers
                    });
                    break;
                }
                default:
                    headers[key] = interpolateIfNeeded(value, {
                        credentials: connection.credentials,
                        ...(connection.credentials as Record<string, string>),
                        method: config.method,
                        ...stableReplacers,
                        ...baseReplacers
                    });
                    break;
            }
        }
    }

    if (config.headers) {
        // Headers set in scripts should override the default ones except for special headers like 'user-agent'
        for (const key of providedHeaders) {
            if (headers[key]) {
                config.headers[key] = headers[key];
            }
        }

        headers = { ...headers, ...config.headers };
    }

    if (connection.credentials.type === 'AWS_SIGV4') {
        // Sign last so caller-supplied headers (e.g. x-amz-target for DynamoDB / CloudWatch Logs)
        // are part of the canonical request. The signer overlays its own authorization/host/
        // x-amz-* headers on top after computing the signature.
        const signedHeaders = signAwsSigV4Request({
            url,
            method: config.method,
            headers,
            body: resolveSigV4Payload(config),
            credentials: connection.credentials
        });
        removeExistingHeaders(headers, Object.keys(signedHeaders));
        headers = { ...headers, ...signedHeaders };
    }

    const staticSigV4 = 'proxy' in config.provider ? config.provider.proxy?.aws_sigv4 : undefined;
    // A caller that sends its own authorization signed the request itself, for example for another
    // service on a baseUrlOverride host (Tigris IAM or STS), so it's left as is.
    const callerSignedRequest = Object.keys(config.headers ?? {}).some((key) => key.toLowerCase() === 'authorization');
    if (staticSigV4 && connection.credentials.type === 'BASIC' && !callerSignedRequest) {
        // S3-compatible APIs with long-lived keys: the username and password are the access key ID and
        // secret access key. Sign last, like AWS_SIGV4, so caller x-amz-* headers are part of the signature,
        // and drop the Basic header, which the signature replaces.
        removeExistingHeaders(headers, ['authorization']);
        const { username, password } = connection.credentials as BasicApiCredentials;
        const signedHeaders = signAwsSigV4Request({
            url,
            method: config.method,
            headers,
            body: resolveSigV4Payload(config),
            credentials: {
                access_key_id: username,
                secret_access_key: password ?? '',
                region: staticSigV4.region,
                service: staticSigV4.service
            }
        });
        removeExistingHeaders(headers, Object.keys(signedHeaders));
        headers = { ...headers, ...signedHeaders };
    }

    return headers;
}

function resolveSigV4Payload(config: ApplicationConstructedProxyConfiguration): string | Buffer | null {
    if (!methodDataAllowed.includes(config.method)) {
        return '';
    }

    if (!config.data) {
        return '';
    }

    if (typeof config.data === 'string' || Buffer.isBuffer(config.data)) {
        return config.data;
    }

    if (isFormData(config.data)) {
        return null;
    }

    // URLSearchParams serializes to form-encoded (a=1&b=2), which is what axios sends — sign that exact
    // body, not JSON.stringify (which would produce "{}" and yield SignatureDoesNotMatch).
    if (config.data instanceof URLSearchParams) {
        return config.data.toString();
    }

    if (typeof config.data === 'object') {
        try {
            return JSON.stringify(config.data);
        } catch {
            return null;
        }
    }

    return '';
}

function removeExistingHeaders(headers: Record<string, string>, keys: string[]) {
    if (!keys.length) {
        return;
    }

    const lower = keys.map((key) => key.toLowerCase());
    for (const currentKey of Object.keys(headers)) {
        if (lower.includes(currentKey.toLowerCase())) {
            Reflect.deleteProperty(headers, currentKey);
        }
    }
}

function isFormData(value: unknown): value is FormData {
    return Boolean(value && typeof (value as FormData).getBoundary === 'function');
}
