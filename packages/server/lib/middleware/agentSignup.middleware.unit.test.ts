import { RateLimiterMemory } from 'rate-limiter-flexible';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { metrics } from '@nangohq/utils';

import { agentSignupRateLimitMessage, createAgentSignupRateLimit, rateLimitKeyForIp } from './agentSignup.middleware.js';

import type { NextFunction, Request, Response } from 'express';

function makeRes() {
    const headers: Record<string, unknown> = {};
    let statusCode: number | undefined;
    let body: unknown;
    const res = {
        setHeader: (name: string, value: unknown) => {
            headers[name] = value;
            return res;
        },
        status: (code: number) => {
            statusCode = code;
            return res;
        },
        send: (payload: unknown) => {
            body = payload;
            return res;
        }
    };
    return { res: res as unknown as Response, getHeaders: () => headers, getStatusCode: () => statusCode, getBody: () => body };
}

function withLimit(points: number) {
    const limiter = new RateLimiterMemory({ keyPrefix: 'test-agent-signup', points, duration: 86400, blockDuration: 0 });
    return createAgentSignupRateLimit({ getLimiter: () => Promise.resolve(limiter) });
}

function fromIp(ip: string) {
    return { ip } as Request;
}

describe('rateLimitKeyForIp', () => {
    it('keeps an IPv4 address as is', () => {
        expect(rateLimitKeyForIp('203.0.113.7')).toBe('203.0.113.7');
    });

    it('treats an IPv4-mapped IPv6 address as its IPv4 address', () => {
        expect(rateLimitKeyForIp('::ffff:203.0.113.7')).toBe('203.0.113.7');
    });

    it('keys IPv6 addresses by their /64', () => {
        expect(rateLimitKeyForIp('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2::/64');
        expect(rateLimitKeyForIp('2001:db8:1:2::9')).toBe('2001:db8:1:2::/64');
    });

    it('gives the same key to every spelling of the same /64', () => {
        expect(rateLimitKeyForIp('2001:0DB8:0001:0002:ffff::1')).toBe(rateLimitKeyForIp('2001:db8:1:2::abcd'));
        expect(rateLimitKeyForIp('2001:db8::1')).toBe('2001:db8::/64');
        expect(rateLimitKeyForIp('fe80::1%eth0')).toBe('fe80::/64');
    });

    it('keeps different /64s apart', () => {
        expect(rateLimitKeyForIp('2001:db8:1:2::1')).not.toBe(rateLimitKeyForIp('2001:db8:1:3::1'));
    });
});

describe('agentSignupRateLimit middleware', () => {
    let next: NextFunction;

    beforeEach(() => {
        next = vi.fn();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('lets requests under the limit through', async () => {
        const middleware = withLimit(2);

        await middleware(fromIp('203.0.113.1'), makeRes().res, next);
        await middleware(fromIp('203.0.113.1'), makeRes().res, next);

        expect(next).toHaveBeenCalledTimes(2);
    });

    it('rejects an IP over the limit with a 429 the agent can act on', async () => {
        const increment = vi.spyOn(metrics, 'increment');
        const middleware = withLimit(1);
        await middleware(fromIp('203.0.113.2'), makeRes().res, next);

        const { res, getStatusCode, getBody, getHeaders } = makeRes();
        await middleware(fromIp('203.0.113.2'), res, next);

        expect(next).toHaveBeenCalledTimes(1);
        expect(getStatusCode()).toBe(429);
        expect(getBody()).toEqual({ error: { code: 'too_many_request', message: agentSignupRateLimitMessage } });
        expect(getHeaders()['Retry-After']).toBeGreaterThan(0);
        expect(increment).toHaveBeenCalledWith(metrics.Types.AGENT_SIGNUP_RATE_LIMITED);
    });

    it('counts every address of an IPv6 /64 together', async () => {
        const middleware = withLimit(1);
        await middleware(fromIp('2001:db8:1:2::1'), makeRes().res, next);

        const { res, getStatusCode } = makeRes();
        await middleware(fromIp('2001:db8:1:2::2'), res, next);

        expect(getStatusCode()).toBe(429);
    });

    it('counts each IP separately', async () => {
        const middleware = withLimit(1);

        await middleware(fromIp('203.0.113.3'), makeRes().res, next);
        await middleware(fromIp('203.0.113.4'), makeRes().res, next);

        expect(next).toHaveBeenCalledTimes(2);
    });

    it('refuses the signup when the limit cannot be checked', async () => {
        const middleware = createAgentSignupRateLimit({ getLimiter: () => Promise.reject(new Error('redis down')) });

        const { res, getStatusCode } = makeRes();
        await middleware(fromIp('203.0.113.5'), res, next);

        expect(next).not.toHaveBeenCalled();
        expect(getStatusCode()).toBe(429);
    });
});
