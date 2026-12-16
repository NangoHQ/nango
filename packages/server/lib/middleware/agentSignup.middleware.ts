import { Address4, Address6 } from 'ip-address';
import { RateLimiterRedis, RateLimiterRes } from 'rate-limiter-flexible';

import { getRedisUrl } from '@nangohq/kvstore';
import { getLogger, isCloud, metrics } from '@nangohq/utils';

import { envs } from '../env.js';
import { createRateLimiterRedisClient } from '../utils/rateLimiterRedisClient.js';

import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { RateLimiterAbstract } from 'rate-limiter-flexible';

const logger = getLogger('AgentSignup');

const ONE_DAY_IN_SECONDS = 24 * 60 * 60;

export const agentSignupRateLimitMessage =
    'Too many agent signups from this IP address. Ask the user to sign up at https://app.nango.dev, then create a dev API key for you in the dashboard.';

/**
 * Disabled, the route answers like a route that doesn't exist.
 * Where signup is closed, the claim would be refused, so agents can't create accounts either.
 * Nor where signup is limited to some email domains: an agent signup has no email to check.
 */
export const agentSignupEnabled: RequestHandler = (_req, _res, next) => {
    if (isCloud && envs.AGENT_SIGNUP_ENABLED && envs.AUTH_ALLOW_SIGNUP && envs.AUTH_SIGNUP_ALLOWED_DOMAINS.length === 0) {
        next();
        return;
    }
    next('route');
};

export function rateLimitKeyForIp(ip: string): string {
    if (Address4.isValid(ip) || !Address6.isValid(ip)) {
        return ip;
    }
    const address = new Address6(ip);
    // An IPv4 client on an IPv6 socket shows up as ::ffff:1.2.3.4. Count it under its IPv4 address.
    if (address.is4()) {
        return address.to4().correctForm();
    }
    // Every address in a /64 shares one limit, as one customer.
    return `${new Address6(`${address.correctForm()}/64`).startAddress().correctForm()}/64`;
}

/**
 * Fails closed: the per-IP limit is the only gate on agent signups, so when it can't be checked, signups stop.
 */
export function createAgentSignupRateLimit(deps: { getLimiter: () => Promise<RateLimiterAbstract> }) {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const limiter = await deps.getLimiter();
            await limiter.consume(rateLimitKeyForIp(req.ip ?? ''), 1);
        } catch (err) {
            if (err instanceof RateLimiterRes) {
                metrics.increment(metrics.Types.AGENT_SIGNUP_RATE_LIMITED);
                res.setHeader('Retry-After', Math.max(1, Math.ceil(err.msBeforeNext / 1000)));
            } else {
                logger.error('Failed to check the agent signup rate limit', { error: err });
            }
            res.status(429).send({ error: { code: 'too_many_request', message: agentSignupRateLimitMessage } });
            return;
        }
        next();
    };
}

let limiterPromise: Promise<RateLimiterAbstract> | null = null;

async function buildLimiter(): Promise<RateLimiterAbstract> {
    const opts = { keyPrefix: 'agent-signup', points: envs.AGENT_SIGNUP_RATE_LIMIT_PER_DAY, duration: ONE_DAY_IN_SECONDS, blockDuration: 0 };

    const url = getRedisUrl();
    // Fail closed
    if (!url) {
        throw new Error('Agent signup rate limit requires Redis: set NANGO_REDIS_URL or NANGO_REDIS_HOST');
    }

    const redisClient = await createRateLimiterRedisClient(url);
    redisClient.on('error', (err) => {
        logger.error(`Redis (agent signup rate-limiter) error: ${err}`);
    });
    return new RateLimiterRedis({ storeClient: redisClient, useRedisPackage: true, ...opts });
}

export const agentSignupRateLimit = createAgentSignupRateLimit({
    getLimiter: () => {
        if (!limiterPromise) {
            limiterPromise = buildLimiter().catch((err: unknown) => {
                limiterPromise = null;
                throw err;
            });
        }
        return limiterPromise;
    }
});
