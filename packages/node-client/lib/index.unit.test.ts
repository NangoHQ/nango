import crypto from 'node:crypto';

import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getDedupKeyOriginalCall, Nango } from './index.js';

import type { NangoProps } from './types.js';
import type { AxiosResponse } from 'axios';

describe('callTool', () => {
    it('passes input and returns the response directly', async () => {
        const nango = new Nango({ secretKey: 'test' });
        const post = vi.fn().mockResolvedValue({ data: { deleted: true } });
        // @ts-expect-error - mock the private HTTP client
        nango.http = { post };
        const body = { input: { eventId: 'event123' } };
        const output = await nango.callTool({ connectionId: 'customer/id', name: 'calendar_delete_event' }, body);
        expect(post).toHaveBeenCalledWith(
            expect.stringContaining('/connections/customer%2Fid/tools/calendar_delete_event/calls'),
            body,
            expect.objectContaining({ headers: expect.objectContaining({ 'Content-Type': 'application/json' }) })
        );
        expect(output).toStrictEqual({ deleted: true });
    });

    it('sends the integration and dedup key headers', async () => {
        const nango = new Nango({ secretKey: 'test' });
        const post = vi.fn().mockResolvedValue({ data: {} });
        // @ts-expect-error - mock the private HTTP client
        nango.http = { post };
        await nango.callTool({ connectionId: 'c', name: 'tool' }, { input: {} }, { 'provider-config-key': 'github', 'nango-dedup-key': 'order-123' });
        expect(post).toHaveBeenCalledWith(
            expect.any(String),
            { input: {} },
            expect.objectContaining({ headers: expect.objectContaining({ 'provider-config-key': 'github', 'nango-dedup-key': 'order-123' }) })
        );
    });

    it('sends neither header when none is given', async () => {
        const nango = new Nango({ secretKey: 'test' });
        const post = vi.fn().mockResolvedValue({ data: {} });
        // @ts-expect-error - mock the private HTTP client
        nango.http = { post };
        await nango.callTool({ connectionId: 'c', name: 'tool' }, { input: {} });
        const { headers } = post.mock.calls[0]![2];
        expect(headers).not.toHaveProperty('provider-config-key');
        expect(headers).not.toHaveProperty('nango-dedup-key');
    });
});

describe('getDedupKeyOriginalCall', () => {
    function httpError(status: number, data: unknown) {
        return new AxiosError('failed', undefined, undefined, undefined, { status, data } as AxiosResponse);
    }
    const original = { status: 'succeeded', completed_at: '2026-12-09T10:00:00.000Z', output: { id: 42 } };

    it('returns the first call for the 409 of a dedup key that was already used', () => {
        const err = httpError(409, { error: { code: 'dedup_key_already_used', message: 'This dedup key was already used.', original } });
        expect(getDedupKeyOriginalCall(err)).toStrictEqual(original);
    });

    it.each([
        ['a 409 with another code', httpError(409, { error: { code: 'conflict', original } })],
        ['another status with the same code', httpError(500, { error: { code: 'dedup_key_already_used', original } })],
        ['a response without a body', httpError(409, undefined)],
        ['a 409 with the code but no first call', httpError(409, { error: { code: 'dedup_key_already_used' } })],
        ['an error that is not an HTTP error', new Error('boom')]
    ])('returns null for %s', (_name, err) => {
        expect(getDedupKeyOriginalCall(err)).toBeNull();
    });
});

describe('triggerSync', () => {
    const nango = new Nango({ secretKey: 'test' });
    const mockHttp = {
        post: vi.fn()
    };
    // @ts-expect-error - we're mocking the http instance
    nango.http = mockHttp;

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('should handle sync_mode as a string', async () => {
        await nango.triggerSync('test-provider', ['test-sync'], undefined, 'full_refresh');

        expect(mockHttp.post).toHaveBeenCalledWith(
            expect.any(String),
            {
                syncs: ['test-sync'],
                provider_config_key: 'test-provider',
                connection_id: undefined,
                sync_mode: 'full_refresh'
            },
            expect.any(Object)
        );
    });

    it('should handle sync_mode as a boolean (true)', async () => {
        await nango.triggerSync('test-provider', ['test-sync'], undefined, true);

        expect(mockHttp.post).toHaveBeenCalledWith(
            expect.any(String),
            {
                syncs: ['test-sync'],
                provider_config_key: 'test-provider',
                connection_id: undefined,
                sync_mode: 'full_refresh'
            },
            expect.any(Object)
        );
    });

    it('should handle sync_mode as a boolean (false)', async () => {
        await nango.triggerSync('test-provider', ['test-sync'], undefined, false);

        expect(mockHttp.post).toHaveBeenCalledWith(
            expect.any(String),
            {
                syncs: ['test-sync'],
                provider_config_key: 'test-provider',
                connection_id: undefined,
                sync_mode: 'incremental'
            },
            expect.any(Object)
        );
    });

    it('should handle opts with reset: true', async () => {
        await nango.triggerSync('test-provider', ['test-sync'], 'conn-123', { reset: true });

        expect(mockHttp.post).toHaveBeenCalledWith(
            expect.any(String),
            {
                syncs: ['test-sync'],
                provider_config_key: 'test-provider',
                connection_id: 'conn-123',
                opts: { reset: true }
            },
            expect.any(Object)
        );
    });

    it('should handle opts with emptyCache: true', async () => {
        await nango.triggerSync('test-provider', ['test-sync'], undefined, { emptyCache: true });

        expect(mockHttp.post).toHaveBeenCalledWith(
            expect.any(String),
            {
                syncs: ['test-sync'],
                provider_config_key: 'test-provider',
                connection_id: undefined,
                opts: { emptyCache: true }
            },
            expect.any(Object)
        );
    });

    it('should handle opts with both reset and emptyCache', async () => {
        await nango.triggerSync('test-provider', ['test-sync'], undefined, { reset: true, emptyCache: true });

        expect(mockHttp.post).toHaveBeenCalledWith(
            expect.any(String),
            {
                syncs: ['test-sync'],
                provider_config_key: 'test-provider',
                connection_id: undefined,
                opts: { reset: true, emptyCache: true }
            },
            expect.any(Object)
        );
    });
});

describe('listConnections', () => {
    const nango = new Nango({ secretKey: 'test', host: 'https://example.com' });
    const mockHttp = {
        get: vi.fn()
    };

    // @ts-expect-error - we're mocking the http instance
    nango.http = mockHttp;

    beforeEach(() => {
        vi.clearAllMocks();
        mockHttp.get.mockResolvedValue({ data: { connections: [] } });
    });

    it('should serialize displayName/email tags as connection tag filters', async () => {
        await nango.listConnections({
            tags: { displayName: 'My User', email: 'user@example.com' }
        });

        expect(mockHttp.get).toHaveBeenCalledOnce();

        const calledUrl = mockHttp.get.mock.calls[0]?.[0] as string;
        const url = new URL(calledUrl);

        expect(url.pathname).toBe('/connections');

        expect(url.searchParams.get('tags[end_user_display_name]')).toBe('My User');
        expect(url.searchParams.get('tags[end_user_email]')).toBe('user@example.com');

        expect(url.searchParams.has('search')).toBe(false);
        expect(url.searchParams.has('email')).toBe(false);
    });

    it('should serialize arbitrary tags using tags[...] query params', async () => {
        await nango.listConnections({
            tags: { Foo: 'Bar' }
        });

        const calledUrl = mockHttp.get.mock.calls[0]?.[0] as string;
        const url = new URL(calledUrl);

        expect(url.searchParams.get('tags[foo]')).toBe('Bar');
    });
});

describe('verifySignature', () => {
    it('should verify an untampered payload', () => {
        const secretKey = 'test-secret-key';
        const nango = new Nango({ secretKey });

        const body = {
            type: 'sync',
            connectionId: 'test-connection',
            providerConfigKey: 'test-provider',
            syncName: 'test-sync',
            model: 'TestModel',
            responseResults: { added: 5, updated: 0, deleted: 0 }
        };

        const bodyString = JSON.stringify(body);
        const signature = crypto.createHash('sha256').update(`${secretKey}${bodyString}`).digest('hex');
        const isValid = nango.verifyWebhookSignature(signature, body);
        expect(isValid).toBe(true);
    });
});

describe('verifyIncomingWebhookRequest', () => {
    const secretKey = 'test-secret-key';
    const nango = new Nango({ secretKey });

    let body = {};
    let bodyString: string;
    let oldSignature: string;
    let hmacSignature: string;

    beforeEach(() => {
        body = {
            type: 'sync',
            connectionId: 'test-connection',
            providerConfigKey: 'test-provider',
            syncName: 'test-sync',
            model: 'TestModel',
            responseResults: { added: 5, updated: 0, deleted: 0 }
        };
        bodyString = JSON.stringify(body);
        oldSignature = crypto.createHash('sha256').update(`${secretKey}${bodyString}`).digest('hex');
        hmacSignature = crypto.createHmac('sha256', secretKey).update(bodyString).digest('hex');
    });

    it('should use the X-Nango-Hmac-Sha256 header to verify webhook', () => {
        const headers = {
            'x-nango-signature': oldSignature,
            'x-nango-hmac-sha256': hmacSignature,
            'content-type': 'application/json',
            'user-agent': 'nango/1.0.0'
        };

        const isValid = nango.verifyIncomingWebhookRequest(bodyString, headers);

        expect(isValid).toBe(true);
    });

    it('should return false when X-Nango-Hmac-Sha256 signature is invalid', () => {
        const headers = {
            'x-nango-hmac-sha256': 'invalid-signature',
            'content-type': 'application/json',
            'user-agent': 'nango/1.0.0'
        };

        const isValid = nango.verifyIncomingWebhookRequest(bodyString, headers);

        expect(isValid).toBe(false);
    });

    it('should return false when X-Nango-Hmac-Sha256 header is missing (even if X-Nango-Signature is present)', () => {
        const headers = {
            'x-nango-signature': oldSignature,
            'content-type': 'application/json',
            'user-agent': 'nango/1.0.0'
        };

        const isValid = nango.verifyIncomingWebhookRequest(bodyString, headers);

        expect(isValid).toBe(false);
    });

    it('should handle case-insensitive header names', () => {
        const headersUpperCase = {
            'X-Nango-Hmac-Sha256': hmacSignature,
            'Content-Type': 'application/json'
        };

        const headersMixedCase = {
            'X-NANGO-HMAC-SHA256': hmacSignature,
            'content-type': 'application/json'
        };

        const headersLowerCase = {
            'x-nango-hmac-sha256': hmacSignature,
            'content-type': 'application/json'
        };

        expect(nango.verifyIncomingWebhookRequest(bodyString, headersUpperCase)).toBe(true);
        expect(nango.verifyIncomingWebhookRequest(bodyString, headersMixedCase)).toBe(true);
        expect(nango.verifyIncomingWebhookRequest(bodyString, headersLowerCase)).toBe(true);
    });
});

describe('verifyIncomingWebhookRequest with a separate webhook signing key', () => {
    const secretKey = 'test-secret-key';
    const webhookSigningKey = 'test-webhook-signing-key';

    const body = {
        type: 'sync',
        connectionId: 'test-connection',
        providerConfigKey: 'test-provider',
        syncName: 'test-sync',
        model: 'TestModel',
        responseResults: { added: 5, updated: 0, deleted: 0 }
    };
    const bodyString = JSON.stringify(body);
    const signatureFromSigningKey = crypto.createHmac('sha256', webhookSigningKey).update(bodyString).digest('hex');
    const signatureFromSecretKey = crypto.createHmac('sha256', secretKey).update(bodyString).digest('hex');

    it('should verify webhooks signed with the webhook signing key', () => {
        const nango = new Nango({ secretKey, webhookSigningKey });

        expect(nango.verifyIncomingWebhookRequest(bodyString, { 'x-nango-hmac-sha256': signatureFromSigningKey })).toBe(true);
    });

    it('should reject webhooks signed with the secret key when a webhook signing key is set', () => {
        const nango = new Nango({ secretKey, webhookSigningKey });

        expect(nango.verifyIncomingWebhookRequest(bodyString, { 'x-nango-hmac-sha256': signatureFromSecretKey })).toBe(false);
    });

    it('should fall back to the secret key when no webhook signing key is set', () => {
        const nango = new Nango({ secretKey });

        expect(nango.verifyIncomingWebhookRequest(bodyString, { 'x-nango-hmac-sha256': signatureFromSecretKey })).toBe(true);
    });
});

describe('apiKey / secretKey', () => {
    it('should accept apiKey and use it as the bearer token', () => {
        const apiKey = 'test-api-key';
        const nango = new Nango({ apiKey });

        expect(nango.apiKey).toBe(apiKey);
        expect(nango.secretKey).toBeUndefined();
    });

    it('should not use the apiKey to verify webhooks (must set webhookSigningKey)', () => {
        const apiKey = 'test-api-key';
        const nango = new Nango({ apiKey });

        const body = JSON.stringify({ type: 'sync' });
        const signature = crypto.createHmac('sha256', apiKey).update(body).digest('hex');
        // No webhookSigningKey and no deprecated secretKey, so there is no signing key to fall back to.
        expect(nango.verifyIncomingWebhookRequest(body, { 'x-nango-hmac-sha256': signature })).toBe(false);
    });

    it('should verify webhooks with webhookSigningKey when constructed with apiKey', () => {
        const nango = new Nango({ apiKey: 'test-api-key', webhookSigningKey: 'test-signing-key' });

        const body = JSON.stringify({ type: 'sync' });
        const signature = crypto.createHmac('sha256', 'test-signing-key').update(body).digest('hex');
        expect(nango.verifyIncomingWebhookRequest(body, { 'x-nango-hmac-sha256': signature })).toBe(true);
    });

    it('should still accept the deprecated secretKey for both the bearer token and webhook fallback', () => {
        const secretKey = 'test-secret-key';
        const nango = new Nango({ secretKey });

        expect(nango.apiKey).toBe(secretKey);
        expect(nango.secretKey).toBe(secretKey);

        const body = JSON.stringify({ type: 'sync' });
        const signature = crypto.createHmac('sha256', secretKey).update(body).digest('hex');
        expect(nango.verifyIncomingWebhookRequest(body, { 'x-nango-hmac-sha256': signature })).toBe(true);
    });

    it('should throw when both apiKey and secretKey are provided', () => {
        // The type forbids passing both (XOR); cast to exercise the runtime guard for JS callers.
        expect(() => new Nango({ apiKey: 'the-api-key', secretKey: 'the-secret-key' } as unknown as NangoProps)).toThrow(/not both/);
    });

    it('should throw when neither apiKey nor secretKey is provided', () => {
        // The type requires at least one credential; cast to exercise the runtime guard defensively.
        expect(() => new Nango({} as unknown as NangoProps)).toThrow(/API key/);
    });
});

describe('proxy params serialization', () => {
    it('repeats keys for array params and skips null/undefined values', async () => {
        const nango = new Nango({ secretKey: 'test' });
        const get = vi.fn().mockResolvedValue({ data: {} });
        // @ts-expect-error - mock the private HTTP client
        nango.http = { get };

        await nango.get({
            endpoint: '/calendars/qa-invoices/events?eventTypes=stale',
            connectionId: 'demo',
            providerConfigKey: 'google-calendar',
            params: {
                eventTypes: ['default', undefined, 'focusTime', null] as unknown as string[],
                single: 'value',
                empty: undefined as unknown as string,
                nothing: null as unknown as string
            }
        });

        const calledUrl = new URL(get.mock.calls[0]![0] as string);
        expect(calledUrl.searchParams.getAll('eventTypes')).toStrictEqual(['default', 'focusTime']);
        expect(calledUrl.searchParams.get('single')).toBe('value');
        expect(calledUrl.searchParams.has('empty')).toBe(false);
        expect(calledUrl.searchParams.has('nothing')).toBe(false);
    });
});
