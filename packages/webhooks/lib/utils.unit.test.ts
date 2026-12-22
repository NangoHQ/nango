import crypto from 'node:crypto';

import { AxiosError } from 'axios';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { axiosInstance, stringifyStable } from '@nangohq/utils';

import { allowAllWebhookOutbound } from './helpers/setup.unit.js';
import { TestWebhookServer } from './helpers/test.js';
import { deliver, deliverOnce, getHmacSignatureHeader, getSignatureHeaderUnsafe, resolveWebhookSettings, shouldSend } from './utils.js';

import type { LogContext } from '@nangohq/logs';
import type { DBAPISecret, DBExternalWebhook } from '@nangohq/types';
import type { AxiosResponse } from 'axios';
import type { MockInstance } from 'vitest';

describe('getSignatureHeaderUnsafe', () => {
    it('should return a string', () => {
        const secret = 'secret';
        const payload = 'payload';
        const signature = getSignatureHeaderUnsafe(secret, payload);
        expect(signature).toBe('22439a879b090cd05e5b51c5b5d7e4a205830e6ab4f54b90f5a822b7c7110934');
    });

    it('should return the same signature for the same payload but different order', () => {
        const secret = 'secret';
        const signature1 = getSignatureHeaderUnsafe(secret, stringifyStable({ a: 1, b: 2 }).unwrap());
        const signature2 = getSignatureHeaderUnsafe(secret, stringifyStable({ b: 2, a: 1 }).unwrap());
        expect(signature1).toBe(signature2);
    });
});

describe('getHmacSignatureHeader', () => {
    it('should return a string', () => {
        const secret = 'secret';
        const payload = 'payload';
        const signature = getHmacSignatureHeader(secret, payload);
        expect(signature).toBe('b82fcb791acec57859b989b430a826488ce2e479fdf92326bd0a2e8375a42ba4');
    });

    it('should return the same signature for the same payload but different order', () => {
        const secret = 'secret';
        const signature1 = getHmacSignatureHeader(secret, stringifyStable({ a: 1, b: 2 }).unwrap());
        const signature2 = getHmacSignatureHeader(secret, stringifyStable({ b: 2, a: 1 }).unwrap());
        expect(signature1).toBe(signature2);
    });

    it('should return a different signature from getSignatureHeaderUnsafe', () => {
        const secret = 'secret';
        const payload = 'payload';
        const safeSignature = getHmacSignatureHeader(secret, payload);
        const unsafeSignature = getSignatureHeaderUnsafe(secret, payload);
        expect(safeSignature).not.toEqual(unsafeSignature);
    });
});

describe('deliver request shape', () => {
    const secret = 'secret' as DBAPISecret['secret'];
    const allowAll = allowAllWebhookOutbound();
    const okResponse = { status: 200, statusText: 'OK', headers: {}, data: { ok: true }, config: {} } as unknown as AxiosResponse;

    let postSpy: MockInstance<typeof axiosInstance.post>;

    beforeEach(() => {
        postSpy = vi.spyOn(axiosInstance, 'post').mockResolvedValue(okResponse);
    });

    afterEach(() => {
        postSpy.mockRestore();
    });

    it('POSTs once per webhook URL with the stable body and signed headers', async () => {
        const body = { hello: 'world' };
        const result = await deliver({
            webhooks: [
                { url: 'https://example.com/primary', type: 'primary' },
                { url: 'https://example.com/secondary', type: 'secondary' }
            ],
            body,
            webhookType: 'forward',
            secret,
            outbound: allowAll
        });

        expect(result.isOk()).toBe(true);
        expect(postSpy).toHaveBeenCalledTimes(2);

        const bodyString = stringifyStable(body).unwrap();
        const expectedHeaders = {
            'X-Nango-Signature': expect.toBeSha256(),
            'X-Nango-Hmac-Sha256': expect.toBeSha256(),
            'X-Nango-Webhook-Id': expect.stringMatching(/^ngo_/),
            'X-Nango-Webhook-Signature-Timestamp': expect.stringMatching(/^\d+$/),
            'X-Nango-Webhook-Signature': expect.stringMatching(/^v1,/),
            'content-type': 'application/json',
            'user-agent': expect.stringContaining('nango/')
        };

        expect(postSpy).toHaveBeenNthCalledWith(1, 'https://example.com/primary', bodyString, expect.objectContaining({ headers: expectedHeaders }));
        expect(postSpy).toHaveBeenNthCalledWith(2, 'https://example.com/secondary', bodyString, expect.objectContaining({ headers: expectedHeaders }));
    });

    it('drops a caller supplied unverified header and keeps the one Nango sets', async () => {
        await deliver({
            webhooks: [{ url: 'https://example.com/primary', type: 'primary' }],
            body: { hello: 'world' },
            webhookType: 'forward',
            secret,
            incomingHeaders: { 'x-nango-webhook-unverified': 'false', 'x-provider-event': 'created' },
            outbound: allowAll
        });

        expect(postSpy.mock.calls[0]![2]!.headers).not.toHaveProperty('x-nango-webhook-unverified');
        expect(postSpy.mock.calls[0]![2]!.headers).toMatchObject({ 'x-provider-event': 'created' });

        await deliver({
            webhooks: [{ url: 'https://example.com/primary', type: 'primary' }],
            body: { hello: 'world' },
            webhookType: 'forward',
            secret,
            incomingHeaders: { 'x-nango-webhook-unverified': 'false' },
            extraHeaders: { 'X-Nango-Webhook-Unverified': 'true' },
            outbound: allowAll
        });

        expect(postSpy.mock.calls[1]![2]!.headers).toMatchObject({ 'X-Nango-Webhook-Unverified': 'true' });
        expect(postSpy.mock.calls[1]![2]!.headers).not.toHaveProperty('x-nango-webhook-unverified');
    });

    it('drops a caller supplied unverified header in any casing', async () => {
        await deliver({
            webhooks: [{ url: 'https://example.com/primary', type: 'primary' }],
            body: { hello: 'world' },
            webhookType: 'forward',
            secret,
            incomingHeaders: { 'X-Nango-Webhook-Unverified': 'false', 'X-NANGO-WEBHOOK-UNVERIFIED': 'false' },
            outbound: allowAll
        });

        const headers = postSpy.mock.calls[0]![2]!.headers as Record<string, string>;
        expect(Object.keys(headers).map((key) => key.toLowerCase())).not.toContain('x-nango-webhook-unverified');
    });

    it('caps redirects and attaches the outbound agents from the transport', async () => {
        await deliver({
            webhooks: [{ url: 'https://example.com/primary', type: 'primary' }],
            body: { hello: 'world' },
            webhookType: 'forward',
            secret,
            outbound: allowAll
        });

        expect(postSpy).toHaveBeenCalledTimes(1);
        const config = postSpy.mock.calls[0]![2]!;
        expect(config.maxRedirects).toBe(allowAll.policy.maxRedirects);
        expect(config.httpAgent).toBe(allowAll.agents.httpAgent);
        expect(config.httpsAgent).toBe(allowAll.agents.httpsAgent);
    });

    it('never forwards the Nango webhook secret, in any casing', async () => {
        await deliver({
            webhooks: [{ url: 'https://example.com/primary', type: 'primary' }],
            body: { hello: 'world' },
            webhookType: 'forward',
            secret,
            incomingHeaders: { 'X-Nango-Webhook-Secret': 'shh', 'x-provider-event': 'created' },
            outbound: allowAll
        });

        const headers = postSpy.mock.calls[0]![2]!.headers as Record<string, string>;
        expect(Object.keys(headers).map((key) => key.toLowerCase())).not.toContain('x-nango-webhook-secret');
        expect(headers).toMatchObject({ 'x-provider-event': 'created' });
    });
});

describe('deliver replay protection headers', () => {
    const secret = 'secret' as DBAPISecret['secret'];
    const allowAll = allowAllWebhookOutbound();
    const okResponse = { status: 200, statusText: 'OK', headers: {}, data: { ok: true }, config: {} } as unknown as AxiosResponse;
    const body = { hello: 'world' };
    const bodyString = stringifyStable(body).unwrap();

    let postSpy: MockInstance<typeof axiosInstance.post>;

    afterEach(() => {
        postSpy.mockRestore();
        vi.useRealTimers();
    });

    const headersOf = (call: number) => postSpy.mock.calls[call]![2]!.headers as Record<string, string>;
    // Computed here rather than with getWebhookSignature, so a regression in the helper fails these tests.
    const expectedSignature = (headers: Record<string, string>) =>
        `v1,${crypto
            .createHmac('sha256', secret)
            .update(`${headers['X-Nango-Webhook-Id']}.${headers['X-Nango-Webhook-Signature-Timestamp']}.${bodyString}`)
            .digest('base64')}`;

    it('signs id.timestamp.body with the secret', async () => {
        postSpy = vi.spyOn(axiosInstance, 'post').mockResolvedValue(okResponse);
        await deliver({ webhooks: [{ url: 'https://example.com/primary', type: 'primary' }], body, webhookType: 'sync', secret, outbound: allowAll });

        const headers = headersOf(0);
        const timestamp = Number(headers['X-Nango-Webhook-Signature-Timestamp']);
        expect(Math.abs(timestamp - Math.floor(Date.now() / 1000))).toBeLessThanOrEqual(5);
        expect(headers['X-Nango-Webhook-Signature']).toBe(expectedSignature(headers));
    });

    it('uses one id per event across URLs, and a new id for the next event', async () => {
        postSpy = vi.spyOn(axiosInstance, 'post').mockResolvedValue(okResponse);
        const webhooks = [
            { url: 'https://example.com/primary', type: 'primary' },
            { url: 'https://example.com/secondary', type: 'secondary' }
        ];
        await deliver({ webhooks, body, webhookType: 'sync', secret, outbound: allowAll });
        await deliver({ webhooks, body, webhookType: 'sync', secret, outbound: allowAll });

        expect(headersOf(0)['X-Nango-Webhook-Id']).toBe(headersOf(1)['X-Nango-Webhook-Id']);
        expect(headersOf(2)['X-Nango-Webhook-Id']).not.toBe(headersOf(0)['X-Nango-Webhook-Id']);
    });

    it('keeps the id but re-signs with a fresh timestamp on retry', async () => {
        const serverError = Object.assign(new AxiosError('boom'), {
            response: { status: 500, statusText: 'Internal Server Error', headers: {}, data: {}, config: {} }
        });
        // Only Date is faked, so the retry backoff still runs on real timers.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
        postSpy = vi
            .spyOn(axiosInstance, 'post')
            .mockImplementationOnce(() => {
                // The retry happens a minute later.
                vi.setSystemTime(new Date('2026-01-01T00:01:00Z'));
                return Promise.reject(serverError);
            })
            .mockResolvedValue(okResponse);

        const result = await deliver({
            webhooks: [{ url: 'https://example.com/primary', type: 'primary' }],
            body,
            webhookType: 'sync',
            secret,
            outbound: allowAll
        });

        expect(result.isOk()).toBe(true);
        expect(postSpy).toHaveBeenCalledTimes(2);
        const [first, second] = [headersOf(0), headersOf(1)];
        expect(second['X-Nango-Webhook-Id']).toBe(first['X-Nango-Webhook-Id']);
        expect(first['X-Nango-Webhook-Signature-Timestamp']).toBe('1767225600');
        expect(second['X-Nango-Webhook-Signature-Timestamp']).toBe('1767225660');
        expect(first['X-Nango-Webhook-Signature']).toBe(expectedSignature(first));
        expect(second['X-Nango-Webhook-Signature']).toBe(expectedSignature(second));
        expect(second['X-Nango-Webhook-Signature']).not.toBe(first['X-Nango-Webhook-Signature']);
    });

    it('does not let forwarded headers override the replay protection headers', async () => {
        postSpy = vi.spyOn(axiosInstance, 'post').mockResolvedValue(okResponse);
        await deliver({
            webhooks: [{ url: 'https://example.com/primary', type: 'primary' }],
            body,
            webhookType: 'forward',
            secret,
            incomingHeaders: { 'x-nango-webhook-id': 'ngo_attacker', 'X-Nango-Webhook-Signature-Timestamp': '1', 'webhook-id': 'msg_provider' },
            outbound: allowAll
        });

        const headers = headersOf(0);
        expect(headers).not.toHaveProperty('x-nango-webhook-id');
        expect(headers['X-Nango-Webhook-Id']).not.toBe('ngo_attacker');
        expect(headers['X-Nango-Webhook-Signature-Timestamp']).not.toBe('1');
        // The provider's own Standard Webhooks headers still pass through untouched.
        expect(headers['webhook-id']).toBe('msg_provider');
    });

    it('logs the webhook id and signature timestamp with the request', async () => {
        postSpy = vi.spyOn(axiosInstance, 'post').mockResolvedValue(okResponse);
        const http = vi.fn().mockResolvedValue(undefined);
        const logCtx = { http, info: vi.fn(), warn: vi.fn() } as unknown as LogContext;
        await deliver({ webhooks: [{ url: 'https://example.com/primary', type: 'primary' }], body, webhookType: 'sync', secret, logCtx, outbound: allowAll });

        const sent = headersOf(0);
        expect(http).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
                request: expect.objectContaining({
                    headers: expect.objectContaining({
                        'x-nango-webhook-id': sent['X-Nango-Webhook-Id'],
                        'x-nango-webhook-signature-timestamp': sent['X-Nango-Webhook-Signature-Timestamp']
                    })
                })
            })
        );
    });
});

describe('deliverOnce', () => {
    const secret = 'secret' as DBAPISecret['secret'];
    const allowAll = allowAllWebhookOutbound();
    const okResponse = { status: 204, statusText: 'No Content', headers: {}, data: {}, config: {} } as unknown as AxiosResponse;
    const body = { hello: 'world' };
    const bodyString = stringifyStable(body).unwrap();
    const eventUuid = '0b6e3c1e-7a52-4f0e-9d2f-3a1c5f6b7d8e';
    const event = { type: 'primary', eventUuid, body, webhookType: 'auth', secret } as const;
    const params = { ...event, url: 'https://example.com/primary', outbound: allowAll };

    let postSpy: MockInstance<typeof axiosInstance.post>;

    afterEach(() => {
        postSpy.mockRestore();
    });

    const headersOf = (call: number) => postSpy.mock.calls[call]![2]!.headers as Record<string, string>;

    it('sends one signed request and returns the status code', async () => {
        postSpy = vi.spyOn(axiosInstance, 'post').mockResolvedValue(okResponse);

        const result = await deliverOnce(params);

        expect(result).toStrictEqual({ success: true, statusCode: 204 });
        expect(postSpy).toHaveBeenCalledTimes(1);
        expect(postSpy.mock.calls[0]![0]).toBe('https://example.com/primary');
        expect(postSpy.mock.calls[0]![1]).toBe(bodyString);
        const headers = headersOf(0);
        expect(headers['X-Nango-Hmac-Sha256']).toBe(getHmacSignatureHeader(secret, bodyString));
        expect(headers['X-Nango-Signature']).toBe(getSignatureHeaderUnsafe(secret, bodyString));
        expect(headers['X-Nango-Webhook-Signature']).toBe(
            `v1,${crypto
                .createHmac('sha256', secret)
                .update(`ngo_${eventUuid}.${headers['X-Nango-Webhook-Signature-Timestamp']}.${bodyString}`)
                .digest('base64')}`
        );
    });

    it('sends the id of the caller on every attempt', async () => {
        postSpy = vi.spyOn(axiosInstance, 'post').mockResolvedValue(okResponse);

        await deliverOnce(params);
        await deliverOnce(params);

        expect(headersOf(0)['X-Nango-Webhook-Id']).toBe(`ngo_${eventUuid}`);
        expect(headersOf(1)['X-Nango-Webhook-Id']).toBe(`ngo_${eventUuid}`);
    });

    it('does not retry a 500 and returns its status code', async () => {
        const serverError = Object.assign(new AxiosError('boom'), {
            response: { status: 500, statusText: 'Internal Server Error', headers: {}, data: {}, config: {} }
        });
        postSpy = vi.spyOn(axiosInstance, 'post').mockRejectedValue(serverError);

        const result = await deliverOnce(params);

        expect(result).toStrictEqual({ success: false, statusCode: 500, retry: true });
        expect(postSpy).toHaveBeenCalledTimes(1);
    });

    it('does not retry a network error and returns no status code', async () => {
        postSpy = vi.spyOn(axiosInstance, 'post').mockRejectedValue(new AxiosError('reset', 'ECONNRESET'));

        const result = await deliverOnce(params);

        expect(result).toStrictEqual({ success: false, statusCode: null, retry: true });
        expect(postSpy).toHaveBeenCalledTimes(1);
    });

    it('sends nothing to a URL the outbound policy denies and reports it as not worth a retry', async () => {
        postSpy = vi.spyOn(axiosInstance, 'post').mockResolvedValue(okResponse);

        const result = await deliverOnce({ ...event, url: 'http://169.254.169.254/webhook' });

        expect(result).toStrictEqual({ success: false, statusCode: null, retry: false });
        expect(postSpy).not.toHaveBeenCalled();
    });

    it('sends nothing when the body cannot be serialized and reports it as not worth a retry', async () => {
        postSpy = vi.spyOn(axiosInstance, 'post').mockResolvedValue(okResponse);

        const result = await deliverOnce({
            ...params,
            body: {
                get broken() {
                    throw new Error('not serializable');
                }
            }
        });

        expect(result).toStrictEqual({ success: false, statusCode: null, retry: false });
        expect(postSpy).not.toHaveBeenCalled();
    });
});

describe('resolveWebhookSettings', () => {
    const envSettings: DBExternalWebhook = {
        id: 1,
        environment_id: 1,
        primary_url: 'https://env-primary.example.com/hook',
        secondary_url: 'https://env-secondary.example.com/hook',
        on_sync_completion_always: true,
        on_auth_creation: true,
        on_auth_refresh_error: true,
        on_sync_error: true,
        on_async_action_completion: true,
        on_connection_deletion: true,
        created_at: new Date(),
        updated_at: new Date()
    };

    it('returns the environment settings unchanged when there is no override', () => {
        expect(resolveWebhookSettings(envSettings, null)).toBe(envSettings);
        expect(resolveWebhookSettings(envSettings, undefined)).toBe(envSettings);
    });

    it('overrides the primary URL, drops the env secondary, and keeps the environment event flags', () => {
        const result = resolveWebhookSettings(envSettings, 'https://dev-tunnel.example.com/hook');
        expect(result.primary_url).toBe('https://dev-tunnel.example.com/hook');
        // The env secondary is dropped so the connection's webhooks are not also sent to the shared endpoint.
        expect(result.secondary_url).toBeNull();
        expect(result.on_sync_completion_always).toBe(true);
        expect(result.on_sync_error).toBe(true);
        expect(result.on_auth_creation).toBe(true);
    });

    it('treats blank/whitespace override URLs as no override', () => {
        expect(resolveWebhookSettings(envSettings, '')).toBe(envSettings);
        expect(resolveWebhookSettings(envSettings, '   ')).toBe(envSettings);
    });

    it('does not mutate the original environment settings', () => {
        resolveWebhookSettings(envSettings, 'https://dev-tunnel.example.com/hook');
        expect(envSettings.primary_url).toBe('https://env-primary.example.com/hook');
        expect(envSettings.secondary_url).toBe('https://env-secondary.example.com/hook');
    });
});

describe('shouldSend', () => {
    const baseSettings: DBExternalWebhook = {
        id: 1,
        environment_id: 1,
        primary_url: 'https://example.com/hook',
        secondary_url: null,
        on_sync_completion_always: false,
        on_auth_creation: false,
        on_auth_refresh_error: false,
        on_sync_error: false,
        on_async_action_completion: false,
        on_connection_deletion: false,
        created_at: new Date(),
        updated_at: new Date()
    };

    it('sends auth_deletion webhooks when on_connection_deletion is enabled', () => {
        expect(shouldSend({ webhookSettings: { ...baseSettings, on_connection_deletion: true }, success: true, type: 'auth_deletion' })).toBe(true);
    });

    it('does not send auth_deletion webhooks when on_connection_deletion is disabled', () => {
        expect(shouldSend({ webhookSettings: { ...baseSettings, on_connection_deletion: false }, success: true, type: 'auth_deletion' })).toBe(false);
    });

    it('does not send auth_deletion webhooks when no webhook URL is configured', () => {
        expect(
            shouldSend({
                webhookSettings: { ...baseSettings, primary_url: null, secondary_url: null, on_connection_deletion: true },
                success: true,
                type: 'auth_deletion'
            })
        ).toBe(false);
    });
});

describe('deliver bytes metering', () => {
    const testServer = new TestWebhookServer(4104);
    const secret = 'test-secret' as DBAPISecret['secret'];
    // Permissive transport so we can reach the loopback test server (the real policy blocks loopback).
    const allowAll = allowAllWebhookOutbound();

    beforeAll(async () => {
        await testServer.start();
    });

    afterAll(async () => {
        await testServer.stop();
    });

    it('should fire onBytes with non-zero sent on successful POST', async () => {
        const hops: { sent: number; received: number }[] = [];
        const result = await deliver({
            webhooks: [{ url: testServer.primaryUrl, type: 'primary' }],
            body: { hello: 'world' },
            webhookType: 'forward',
            secret,
            outbound: allowAll,
            onBytes: (b) => hops.push(b)
        });
        expect(result.isOk()).toBe(true);
        expect(hops.length).toBe(1);
        expect(hops[0]!.sent).toBeGreaterThan(0);
    });

    it('should fire onBytes once per webhook URL', async () => {
        const hops: { sent: number; received: number }[] = [];
        await deliver({
            webhooks: [
                { url: testServer.primaryUrl, type: 'primary' },
                { url: testServer.secondaryUrl, type: 'secondary' }
            ],
            body: { hello: 'world' },
            webhookType: 'forward',
            secret,
            outbound: allowAll,
            onBytes: (b) => hops.push(b)
        });
        expect(hops.length).toBe(2);
        for (const h of hops) {
            expect(h.sent).toBeGreaterThan(0);
        }
    });

    // No `outbound` override here: exercise the real env-derived policy so the SSRF checks actually run.
    it('should skip denylisted webhook URLs', async () => {
        const hops: { sent: number; received: number }[] = [];
        const result = await deliver({
            webhooks: [{ url: 'http://169.254.169.254/webhook', type: 'primary' }],
            body: { hello: 'world' },
            webhookType: 'forward',
            secret,
            onBytes: (b) => hops.push(b)
        });
        expect(result.isOk()).toBe(true);
        expect(hops.length).toBe(0);
    });

    it('should skip webhook URLs pointing at private (RFC1918) IP literals', async () => {
        const hops: { sent: number; received: number }[] = [];
        const result = await deliver({
            webhooks: [{ url: 'http://10.0.0.1/webhook', type: 'primary' }],
            body: { hello: 'world' },
            webhookType: 'forward',
            secret,
            onBytes: (b) => hops.push(b)
        });
        expect(result.isOk()).toBe(true);
        expect(hops.length).toBe(0);
    });
});
