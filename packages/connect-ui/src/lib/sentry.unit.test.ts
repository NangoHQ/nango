import { describe, expect, it } from 'vitest';

import { APIError } from './api.js';
import { classifyFailure, filterBreadcrumb, scrubEvent } from './sentry.js';

import type { ErrorEvent } from '@sentry/react';

const TOKEN = 'nango_connect_session_secret123';
const PAGE = `https://connect.nango.dev/?session_token=${TOKEN}&apiURL=https%3A%2F%2Fapi.nango.dev#frag`;

describe('scrubEvent', () => {
    it('leaves no session token in any URL field', () => {
        const event: ErrorEvent = {
            type: undefined,
            message: `Request to ${PAGE} failed`,
            request: {
                url: PAGE,
                query_string: `session_token=${TOKEN}`,
                cookies: { a: 'b' },
                headers: { Referer: `https://customer.example.com/settings?session_token=${TOKEN}`, 'User-Agent': 'ua', Authorization: `Bearer ${TOKEN}` }
            },
            exception: {
                values: [
                    { type: 'Error', value: `Failed loading /connect/session?session_token=${TOKEN} and ${PAGE}` },
                    { type: 'TypeError', value: 'Failed to fetch', stacktrace: { frames: [{ filename: PAGE, abs_path: PAGE, lineno: 1 }] } }
                ]
            },
            breadcrumbs: [
                { category: 'navigation', data: { from: PAGE, to: `/integrations?session_token=${TOKEN}` } },
                { category: 'fetch', data: { method: 'GET', url: `https://api.nango.dev/connect/session?session_token=${TOKEN}`, status_code: 401 } },
                { category: 'console', message: TOKEN }
            ],
            extra: { __serialized__: { token: TOKEN } },
            user: { id: 'visit', ip_address: '1.2.3.4', email: 'end-user@example.com', username: 'end-user' },
            contexts: { trace: { trace_id: 't', span_id: 's' }, state: { state: { type: 'zustand', value: { sessionToken: TOKEN } } } },
            server_name: 'end-user-host'
        };

        const scrubbed = scrubEvent(event);

        expect(JSON.stringify(scrubbed)).not.toContain(TOKEN);
        expect(scrubbed.request).toEqual({ url: 'https://connect.nango.dev/', headers: { Referer: 'https://customer.example.com', 'User-Agent': 'ua' } });
        expect(scrubbed.exception?.values?.[0]?.value).toBe('Failed loading /connect/session and https://connect.nango.dev/');
        expect(scrubbed.exception?.values?.[1]?.value).toBe('Failed to fetch');
        expect(scrubbed.message).toBe('Request to https://connect.nango.dev/ failed');
        expect(scrubbed.extra).toBeUndefined();
        expect(scrubbed.user).toEqual({ id: 'visit' });
        expect(scrubbed.server_name).toBeUndefined();
        expect(scrubbed.contexts).toEqual({ trace: { trace_id: 't', span_id: 's' } });
        expect(scrubbed.breadcrumbs).toHaveLength(2);
    });

    it('redacts a session token that has no URL in front of it', () => {
        const scrubbed = scrubEvent({ type: undefined, exception: { values: [{ value: `bad params: ?session_token=${TOKEN}&x=1` }] } });

        expect(scrubbed.exception?.values?.[0]?.value).toBe('bad params: ?session_token=[redacted]&x=1');
    });

    it('leaves text without URLs alone', () => {
        const scrubbed = scrubEvent({ type: undefined, exception: { values: [{ value: 'Cannot read properties of undefined (reading "x")? yes' }] } });

        expect(scrubbed.exception?.values?.[0]?.value).toBe('Cannot read properties of undefined (reading "x")? yes');
    });
});

describe('filterBreadcrumb', () => {
    it.each(['ui.click', 'ui.input', 'console', 'sentry.event', undefined])('drops %s breadcrumbs', (category) => {
        expect(filterBreadcrumb({ category, message: 'button#submit', data: { arguments: [TOKEN] } })).toBeNull();
    });

    it('keeps navigation with the query string and hash stripped', () => {
        expect(filterBreadcrumb({ category: 'navigation', timestamp: 1, data: { from: PAGE, to: `/go?session_token=${TOKEN}#x`, extra: TOKEN } })).toEqual({
            category: 'navigation',
            timestamp: 1,
            type: undefined,
            level: undefined,
            data: { from: 'https://connect.nango.dev/', to: '/go' }
        });
    });

    it.each(['fetch', 'xhr'])('keeps %s method, status and stripped url only', (category) => {
        const breadcrumb = filterBreadcrumb({
            category,
            type: 'http',
            data: { method: 'POST', url: `https://api.nango.dev/connect/telemetry?session_token=${TOKEN}`, status_code: 500, request_body_size: 12 }
        });

        expect(breadcrumb?.data).toEqual({ method: 'POST', url: 'https://api.nango.dev/connect/telemetry', status_code: 500 });
    });
});

describe('classifyFailure', () => {
    it.each(['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed'])('reads a fetch TypeError "%s" as network', (message) => {
        expect(classifyFailure(new TypeError(message))).toEqual({ failure: 'network' });
    });

    it('reads an APIError as api with its status and error code', () => {
        const error = new APIError({ res: new Response(null, { status: 400 }), json: { error: { code: 'invalid_body', message: 'Server text' } } });

        expect(classifyFailure(error)).toEqual({ failure: 'api', status: '400', code: 'invalid_body' });
    });

    it('reads an APIError without a JSON error body as api with its status only', () => {
        const error = new APIError({ res: new Response(null, { status: 502 }), json: undefined });

        expect(classifyFailure(error)).toEqual({ failure: 'api', status: '502' });
    });

    it.each([new TypeError("Cannot read properties of undefined (reading 'x')"), new Error('boom'), 'a string', undefined])('reads %s as crash', (error) => {
        expect(classifyFailure(error)).toEqual({ failure: 'crash' });
    });
});
