import * as Sentry from '@sentry/react';

import { APIError } from './api';

import type { Breadcrumb, BrowserOptions, ErrorEvent } from '@sentry/react';

// Connect UI serves end users of accounts with a signed BAA, so a field reaches Sentry only when listed here.

const URL_WITH_QUERY_OR_HASH = /((?:https?:)?\/\/[^\s?#"'<>]*|\/[^\s?#"'<>]*)[?#][^\s"'<>]*/g;
const SESSION_TOKEN_PARAM = /session_token=[^&\s"'<>]*/g;

export function stripUrl(url: string): string {
    return url.replace(/[?#].*$/s, '');
}

function originOf(url: string): string | undefined {
    try {
        return new URL(url).origin;
    } catch {
        return undefined;
    }
}

export function stripUrlsInText(text: string): string {
    return text.replace(URL_WITH_QUERY_OR_HASH, '$1').replace(SESSION_TOKEN_PARAM, 'session_token=[redacted]');
}

function stringOrUndefined(value: unknown): string | undefined {
    return typeof value === 'string' ? value : undefined;
}

const BREADCRUMB_DATA_KEYS: Record<string, string[]> = {
    navigation: ['from', 'to'],
    fetch: ['method', 'url', 'status_code'],
    xhr: ['method', 'url', 'status_code']
};
const BREADCRUMB_URL_KEYS = new Set(['from', 'to', 'url']);

export function filterBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
    const keys = breadcrumb.category ? BREADCRUMB_DATA_KEYS[breadcrumb.category] : undefined;
    if (!keys) {
        return null;
    }

    const data: Record<string, unknown> = {};
    for (const key of keys) {
        const value: unknown = breadcrumb.data?.[key];
        if (typeof value === 'string' && BREADCRUMB_URL_KEYS.has(key)) {
            data[key] = stripUrl(value);
        } else if (typeof value === 'string' || typeof value === 'number') {
            data[key] = value;
        }
    }

    return { type: breadcrumb.type, category: breadcrumb.category, level: breadcrumb.level, timestamp: breadcrumb.timestamp, data };
}

const EVENT_KEYS = [
    'event_id',
    'timestamp',
    'platform',
    'level',
    'environment',
    'release',
    'dist',
    'sdk',
    'message',
    'exception',
    'request',
    'breadcrumbs',
    'tags',
    'fingerprint',
    'debug_meta'
] as const;
const CONTEXT_KEYS = ['trace', 'react'] as const;

export function scrubEvent(event: ErrorEvent): ErrorEvent {
    if (event.request) {
        const url = stringOrUndefined(event.request.url);
        const refererHeader = stringOrUndefined(event.request.headers?.['Referer']);
        const referer = refererHeader ? originOf(refererHeader) : undefined;
        // The Sentry project's data scrubbing rules delete this after Sentry derives the browser and OS from it.
        const userAgent = stringOrUndefined(event.request.headers?.['User-Agent']);
        const headers = { ...(referer ? { Referer: referer } : {}), ...(userAgent ? { 'User-Agent': userAgent } : {}) };
        event.request = {
            ...(url ? { url: stripUrl(url) } : {}),
            ...(Object.keys(headers).length > 0 ? { headers } : {})
        };
    }

    if (typeof event.message === 'string') {
        event.message = stripUrlsInText(event.message);
    }
    for (const exception of event.exception?.values ?? []) {
        if (typeof exception.value === 'string') {
            exception.value = stripUrlsInText(exception.value);
        }
        for (const frame of exception.stacktrace?.frames ?? []) {
            if (typeof frame.filename === 'string') {
                frame.filename = stripUrl(frame.filename);
            }
            if (typeof frame.abs_path === 'string') {
                frame.abs_path = stripUrl(frame.abs_path);
            }
        }
    }

    if (event.breadcrumbs) {
        event.breadcrumbs = event.breadcrumbs.map(filterBreadcrumb).filter((breadcrumb): breadcrumb is Breadcrumb => breadcrumb !== null);
    }

    const kept: ErrorEvent = { type: undefined };
    for (const key of EVENT_KEYS) {
        if (event[key] !== undefined) {
            Object.assign(kept, { [key]: event[key] });
        }
    }
    const contexts: NonNullable<ErrorEvent['contexts']> = {};
    for (const key of CONTEXT_KEYS) {
        if (event.contexts?.[key]) {
            Object.assign(contexts, { [key]: event.contexts[key] });
        }
    }
    if (Object.keys(contexts).length > 0) {
        kept.contexts = contexts;
    }
    if (typeof event.user?.id === 'string') {
        kept.user = { id: event.user.id };
    }

    return kept;
}

const VISIT_ID_KEY = 'nango_sentry_visit_id';

function randomId(): string {
    // crypto.randomUUID only exists in secure contexts, and Connect UI also runs outside them.
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function visitId(): string {
    try {
        const stored = sessionStorage.getItem(VISIT_ID_KEY);
        if (stored) {
            return stored;
        }
        const id = randomId();
        sessionStorage.setItem(VISIT_ID_KEY, id);
        return id;
    } catch {
        // Browsers that block storage in a third-party iframe throw here.
        return randomId();
    }
}

// Chromium, Firefox and Safari's messages for a fetch that never got a response.
const FETCH_NETWORK_ERROR = /^(Failed to fetch|NetworkError when attempting to fetch resource\.|Load failed)$/;

export type FailureTags = { failure: 'network' } | { failure: 'api'; status: string; code?: string } | { failure: 'crash' };

export function classifyFailure(error: unknown): FailureTags {
    if (error instanceof TypeError && FETCH_NETWORK_ERROR.test(error.message)) {
        return { failure: 'network' };
    }
    if (error instanceof APIError) {
        const json: unknown = error.details.json;
        const code: unknown =
            json && typeof json === 'object' && 'error' in json && json.error && typeof json.error === 'object'
                ? (json.error as { code?: unknown }).code
                : undefined;
        return { failure: 'api', status: String(error.details.res.status), ...(typeof code === 'string' ? { code } : {}) };
    }
    return { failure: 'crash' };
}

export function reportFailure(error: unknown): void {
    const tags = classifyFailure(error);
    // Every APIError shares one message and throw site, so without this all API failures group into one issue.
    const fingerprint = tags.failure === 'api' ? ['{{ default }}', tags.status, tags.code ?? ''] : undefined;
    Sentry.captureException(error, { tags, ...(fingerprint ? { fingerprint } : {}) });
}

export function initSentry(options: Pick<BrowserOptions, 'dsn' | 'environment' | 'transport'>): void {
    Sentry.init({
        ...options,
        // BrowserSession sends a session envelope on every page load, errors or not.
        integrations: (defaults) => defaults.filter((integration) => integration.name !== 'BrowserSession'),
        // Every category defaults to on, so each one this app could send is listed, off or narrowed.
        dataCollection: { userInfo: false, cookies: false, httpHeaders: { allow: ['referer', 'user-agent'] }, httpBodies: [], urlQueryParams: false },
        // classifyFailure matches the browser's exact fetch error text, so the SDK must leave error.message alone.
        enhanceFetchErrorMessages: 'report-only',
        maxBreadcrumbs: 30,
        beforeBreadcrumb: filterBreadcrumb,
        beforeSend: scrubEvent
    });
    Sentry.setTags({
        secure_context: String(window.isSecureContext),
        in_iframe: String(window.self !== window.top),
        language: navigator.language
    });
    Sentry.setUser({ id: visitId() });
}

const dsn = import.meta.env.VITE_SENTRY_DSN;

if (dsn && !import.meta.env.DEV) {
    initSentry({ dsn, environment: import.meta.env.VITE_SENTRY_ENVIRONMENT });
}
