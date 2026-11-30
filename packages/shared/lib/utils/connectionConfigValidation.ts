import * as z from 'zod';

import { getLogger } from '@nangohq/utils';

import { envs } from '../env.js';
import { NangoError } from './error.js';
import { makeLegacyUrl, makeUrl } from './utils.js';

import type { Provider, SimplifiedJSONSchema } from '@nangohq/types';

const logger = getLogger('OAuthHostCheck');

export type OAuthHostCheckMode = 'enforce' | 'log' | 'off';

/** The integration fields the OAuth host checks read: whether it is Nango-managed, and what to log. */
export interface OAuthHostCheckIntegration {
    shared_credentials_id?: number | null | undefined;
    unique_key?: string | undefined;
    provider?: string | undefined;
    environment_id?: number | undefined;
}

const formats: Record<NonNullable<SimplifiedJSONSchema['format']>, { label: string; isValid: (value: string) => boolean }> = {
    hostname: { label: 'hostname', isValid: (value) => /^[a-zA-Z0-9.-]+$/.test(value) },
    uuid: { label: 'UUID', isValid: (value) => z.uuid().safeParse(value).success },
    uri: { label: 'URL', isValid: (value) => z.url().safeParse(value).success },
    email: { label: 'email address', isValid: (value) => z.email().safeParse(value).success }
};

/**
 * Checks one `connection_config` value against its provider schema (enum, format, pattern).
 * Returns an error message, or null when the value is valid.
 * The rules mirror `jsonSchemaToZod` in Connect UI so the server and the UI agree on what is valid.
 */
export function validateConnectionConfigValue(definition: SimplifiedJSONSchema, value: unknown): string | null {
    if (typeof value !== 'string') {
        return `${definition.title} must be a string`;
    }

    if (definition.optional && value === '') {
        return null;
    }

    if (definition.enum && definition.enum.length > 0) {
        return definition.enum.includes(value) ? null : `${definition.title} must be one of: ${definition.enum.join(', ')}`;
    }

    const format = definition.format ? formats[definition.format] : undefined;
    if (format) {
        if (!format.isValid(value)) {
            return `${definition.title} must be a valid ${format.label}`;
        }
    } else if (value === '' && definition.default_value === undefined) {
        // A default_value only waives the requiredness, never the checks below.
        return `${definition.title} cannot be empty`;
    }

    if (definition.pattern) {
        try {
            if (!new RegExp(definition.pattern).test(value)) {
                return `${definition.title} has an invalid format`;
            }
        } catch {
            // Ignore an invalid pattern in the provider schema rather than block the caller.
        }
    }

    return null;
}

/**
 * Connection config keys that only the provider may set: values Nango reads from the token response or the
 * OAuth callback, and fields the template marks as automated. A caller must never be able to preset them.
 */
function getProviderOnlyKeys(provider: Provider): Set<string> {
    const keys = new Set<string>([...(provider.token_response_metadata || []), ...(provider.redirect_uri_metadata || [])]);
    for (const [key, definition] of Object.entries(provider.connection_config || {})) {
        if (definition.automated) {
            keys.add(key);
        }
    }
    return keys;
}

/**
 * Connection config keys whose value reaches the host of the provider's authorization, token or refresh URL:
 * `${connectionConfig.hostname}` in `https://${connectionConfig.hostname}/...`, `${connectionConfig.region}` in
 * `https://api.${connectionConfig.region}.intercom.io/...`, or a value that starts the URL (Zoho `accounts-server`).
 */
export function getOAuthUrlHostKeys(provider: Provider): Set<string> {
    const templates: unknown[] = [provider.authorization_url, 'refresh_url' in provider ? provider.refresh_url : undefined];
    if (typeof provider.token_url === 'string') {
        templates.push(provider.token_url);
    } else if (provider.token_url) {
        templates.push(...Object.values(provider.token_url));
    }

    const keys = new Set<string>();
    for (const template of templates) {
        if (typeof template !== 'string') {
            continue;
        }
        for (const segment of template.split('||')) {
            const trimmed = segment.trim();
            const leading = trimmed.match(/^\$\{connectionConfig\.([^{}]+)\}/);
            if (leading?.[1]) {
                keys.add(leading[1]);
                continue;
            }
            const host = trimmed.match(/^https?:\/\/([^/?#]*)/)?.[1] ?? '';
            for (const match of host.matchAll(/\$\{connectionConfig\.([^{}]+)\}/g)) {
                if (match[1]) {
                    keys.add(match[1]);
                }
            }
        }
    }
    return keys;
}

/**
 * Validates the connection config a caller (an end user holding a connect session token, or a public key)
 * sends when starting an OAuth2 flow.
 * - Keys only the provider may set are dropped.
 * - Keys that reach an OAuth URL host must pass their `connection_config` enum/format/pattern.
 * Every other key is kept as it is.
 */
export function validateCallerConnectionConfig(
    provider: Provider,
    integration: OAuthHostCheckIntegration,
    connectionConfig: Record<string, string>
): { connectionConfig: Record<string, string>; errors: { field: string; message: string }[] } {
    const mode = getOAuthHostCheckMode(integration);
    if (mode === 'off') {
        return { connectionConfig, errors: [] };
    }

    const providerOnlyKeys = getProviderOnlyKeys(provider);
    const hostKeys = getOAuthUrlHostKeys(provider);
    const schema = provider.connection_config || {};
    const errors: { field: string; message: string }[] = [];
    const droppedKeys: string[] = [];
    const sanitized: Record<string, string> = {};

    for (const [key, value] of Object.entries(connectionConfig)) {
        if (providerOnlyKeys.has(key)) {
            droppedKeys.push(key);
            continue;
        }

        const definition = schema[key];
        if (hostKeys.has(key) && definition && !definition.hidden) {
            const message = validateConnectionConfigValue(definition, value);
            if (message) {
                errors.push({ field: key, message });
                continue;
            }
        }

        if (typeof value === 'string') {
            sanitized[key] = value;
        }
    }

    if (mode === 'log') {
        if (errors.length > 0 || droppedKeys.length > 0) {
            logNotEnforced(integration, 'connection config', { errors, droppedKeys });
        }
        return { connectionConfig, errors: [] };
    }

    return { connectionConfig: sanitized, errors };
}

/**
 * Whether an integration uses Nango-managed (shared) OAuth credentials, i.e. Nango's own client secret.
 */
export function usesNangoManagedCredentials(config: { shared_credentials_id?: number | null | undefined }): boolean {
    return config.shared_credentials_id != null;
}

/**
 * How strictly to apply the OAuth host checks to an integration.
 * Nango-managed credentials always enforce. The customer's own OAuth app follows `NANGO_OAUTH_HOST_CHECK`:
 * `enforce` (default) rejects, `log` only logs what would be rejected, `off` skips the checks.
 */
export function getOAuthHostCheckMode(integration: OAuthHostCheckIntegration): OAuthHostCheckMode {
    return usesNangoManagedCredentials(integration) ? 'enforce' : envs.NANGO_OAUTH_HOST_CHECK;
}

function logNotEnforced(integration: OAuthHostCheckIntegration, check: string, details: Record<string, unknown>): void {
    logger.warning(`OAuth host check failed on ${check}, not enforced (NANGO_OAUTH_HOST_CHECK=log)`, {
        provider: integration.provider,
        integration: integration.unique_key,
        environmentId: integration.environment_id,
        ...details
    });
}

/**
 * Builds an OAuth or token URL from a template. Under `NANGO_OAUTH_HOST_CHECK=log` or `off`, integrations on the
 * customer's own OAuth app get the URL built the pre-hardening way, and `log` reports every URL the current
 * `makeUrl` would build differently or reject. Nango-managed credentials always get `makeUrl`.
 */
export function makeOAuthUrl(
    template: string,
    config: Record<string, any>,
    {
        integration,
        skipEncodeKeys,
        connectionId
    }: { integration: OAuthHostCheckIntegration; skipEncodeKeys?: string[] | undefined; connectionId?: string | undefined }
): URL {
    const mode = getOAuthHostCheckMode(integration);
    if (mode === 'enforce') {
        return makeUrl(template, config, skipEncodeKeys);
    }

    const legacyUrl = makeLegacyUrl(template, config, skipEncodeKeys);
    if (mode === 'log') {
        let currentHref: string | null = null;
        try {
            currentHref = makeUrl(template, config, skipEncodeKeys).href;
        } catch {
            // Logged below as a URL the current makeUrl rejects.
        }
        if (currentHref !== legacyUrl.href) {
            logNotEnforced(integration, 'URL interpolation', {
                template,
                legacyHost: legacyUrl.host,
                currentHost: currentHref ? urlHost(currentHref) : 'rejected',
                connectionId
            });
        }
    }
    return legacyUrl;
}

function hostMatches(hostname: string, allowed: string): boolean {
    const host = hostname.toLowerCase().replace(/\.$/, '');
    const suffix = allowed.toLowerCase();
    return host === suffix || host.endsWith(`.${suffix}`);
}

/**
 * Whether a URL Nango is about to call (or redirect to) on behalf of this provider points at one of the
 * provider's own hosts. Providers without `allowed_hosts` are not restricted here.
 */
export function isProviderUrlAllowed(provider: Pick<Provider, 'allowed_hosts'>, url: string | URL): boolean {
    if (!provider.allowed_hosts || provider.allowed_hosts.length === 0) {
        return true;
    }

    let parsed: URL;
    try {
        parsed = typeof url === 'string' ? new URL(url) : url;
    } catch {
        return false;
    }

    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
        return false;
    }

    return provider.allowed_hosts.some((allowed) => hostMatches(parsed.hostname, allowed));
}

function urlHost(url: string | URL): string {
    try {
        return (typeof url === 'string' ? new URL(url) : url).host;
    } catch {
        return 'invalid';
    }
}

/**
 * Checks an OAuth authorization, token or refresh URL before Nango redirects to it or sends the client secret to it.
 * - A provider with `allowed_hosts` only allows those hosts (how strictly: see `getOAuthHostCheckMode`).
 * - On Nango-managed credentials, a provider that builds an OAuth URL host from connection config but has no
 *   `allowed_hosts` is rejected, so a new template can't send Nango's secret to a host the caller chose.
 */
export function assertOAuthUrlAllowed(
    provider: Provider,
    integration: OAuthHostCheckIntegration,
    url: string | URL,
    context: { connectionId?: string | undefined } = {}
): void {
    if (provider.allowed_hosts && provider.allowed_hosts.length > 0) {
        if (isProviderUrlAllowed(provider, url)) {
            return;
        }
        const mode = getOAuthHostCheckMode(integration);
        if (mode === 'enforce') {
            throw new NangoError('provider_host_not_allowed', { host: urlHost(url) });
        }
        if (mode === 'log') {
            logNotEnforced(integration, 'OAuth URL', { host: urlHost(url), connectionId: context.connectionId });
        }
        return;
    }

    if (usesNangoManagedCredentials(integration) && getOAuthUrlHostKeys(provider).size > 0) {
        throw new NangoError('provider_host_not_allowed', { host: urlHost(url), reason: 'missing_allowed_hosts' });
    }
}

/**
 * Checks the values Nango is about to save from a provider's token response or OAuth callback.
 * Any value that is a URL (instance_url, api_domain, accounts-server, ...) must point at one of the provider's
 * own hosts, because it later becomes a token, refresh or proxy URL.
 * Returns the keys that failed.
 */
export function findDisallowedProviderMetadata(
    provider: Pick<Provider, 'allowed_hosts'>,
    integration: OAuthHostCheckIntegration,
    metadata: Record<string, unknown>,
    context: { connectionId?: string | undefined } = {}
): string[] {
    if (!provider.allowed_hosts || provider.allowed_hosts.length === 0) {
        return [];
    }

    const mode = getOAuthHostCheckMode(integration);
    if (mode === 'off') {
        return [];
    }

    const invalid: string[] = [];
    for (const [key, value] of Object.entries(metadata)) {
        if (typeof value !== 'string' || !/^[a-z][a-z0-9+.-]*:/i.test(value.trim())) {
            continue;
        }
        if (!isProviderUrlAllowed(provider, value.trim())) {
            invalid.push(key);
        }
    }

    if (mode === 'log') {
        if (invalid.length > 0) {
            logNotEnforced(integration, 'provider metadata', { fields: invalid, connectionId: context.connectionId });
        }
        return [];
    }
    return invalid;
}
