import { once } from 'node:events';

import express from 'express';
import { RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { envs } from '../env.js';

import type { RequestLocals } from '../utils/express.js';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const consume = vi.spyOn(RateLimiterMemory.prototype, 'consume');
const { rateLimiterMiddleware } = await import('./ratelimit.middleware.js');

describe('rateLimiterMiddleware task token bucket', () => {
    beforeEach(() => {
        consume.mockReset();
        consume.mockResolvedValue(new RateLimiterRes(1, 1000, 1, true));
    });

    it('uses account-task-<id> even when Nango-Is-Script is set', async () => {
        const req = {
            get: (name: string) => (name === 'Nango-Is-Script' ? 'true' : undefined),
            baseUrl: '',
            route: { path: '/proxy/*' },
            path: '/proxy/example',
            ip: '127.0.0.1'
        } as unknown as Request;
        const res = {
            locals: { authType: 'taskToken', account: { id: 42 } },
            setHeader: vi.fn()
        } as unknown as Response<unknown, Partial<RequestLocals>>;
        const next = vi.fn() as unknown as NextFunction;

        await rateLimiterMiddleware(req, res, next);

        expect(consume).toHaveBeenCalledWith('account-task-42', 1);
        expect(next).toHaveBeenCalledOnce();
    });
});

describe('rateLimiterMiddleware strict paths', () => {
    const strictPoints = Math.floor(envs.DEFAULT_RATE_LIMIT_PER_MIN / 6);
    let server: Server;
    let origin: string;

    beforeAll(async () => {
        const api = express.Router();
        const ok: RequestHandler = (_req, res) => {
            res.status(200).end();
        };
        api.route('/account/signup').post(rateLimiterMiddleware, ok);
        api.route('/account/signin').post(rateLimiterMiddleware, ok);
        api.route('/admin/impersonate').post(rateLimiterMiddleware, ok);
        api.route('/invite/:id').post(rateLimiterMiddleware, ok);

        const app = express();
        app.use('/api/v1', api);
        server = app.listen(0, '127.0.0.1');
        await once(server, 'listening');
        origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });

    afterAll(async () => {
        server.close();
        await once(server, 'close');
    });

    beforeEach(() => {
        consume.mockReset();
        consume.mockResolvedValue(new RateLimiterRes(1, 1000, 1, true));
    });

    it.each([
        '/api/v1/account/signup',
        '/API/V1/ACCOUNT/SIGNUP',
        '/API/V1/account/signup',
        '/Api/v1/Account/signUp',
        '/API/V1/account/signin',
        '/API/V1/admin/impersonate',
        '/Api/v1/Admin/Impersonate'
    ])('applies the strict limit to %s', async (url) => {
        const res = await fetch(`${origin}${url}`, { method: 'POST' });

        expect(res.status).toBe(200);
        expect(consume).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^ip-/), strictPoints);
    });

    it.each(['/api/v1/invite/abc', '/API/V1/invite/abc'])('keeps the unauthenticated limit for %s', async (url) => {
        const res = await fetch(`${origin}${url}`, { method: 'POST' });

        expect(res.status).toBe(200);
        expect(consume).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^ip-/), 10);
    });
});
