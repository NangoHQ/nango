import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildManagedAuthContinuation, consumeManagedAuthLogin, startManagedAuthLogin } from './auth.js';

import type { Request } from 'express';

function fakeRequest(): Request {
    const session = {
        save: (cb: (err?: unknown) => void) => {
            cb();
        }
    };
    return { session } as unknown as Request;
}

describe('buildManagedAuthContinuation', () => {
    it('gives an invitation precedence over a return path', () => {
        const token = '8a0de80f-4958-4575-9c25-1e8cf72bf576';
        expect(buildManagedAuthContinuation({ token, returnTo: `/signup/${token}` })).toEqual({ token });
    });

    it('keeps a safe OAuth consent continuation and drops an external one', () => {
        expect(buildManagedAuthContinuation({ returnTo: '/oauth/consent/interaction-id/review' })).toEqual({
            returnTo: '/oauth/consent/interaction-id/review'
        });
        expect(buildManagedAuthContinuation({ returnTo: 'https://attacker.example.com/collect' })).toEqual({ returnTo: '/' });
    });

    it('carries acquisition and the analytics session', () => {
        const acquisition = { acquisition_utm_source: 'facebook', acquisition_landing_path: '/' };
        const analyticsSessionId = '01a158ca-f1ba-7194-bcc8-9ecfef568776';
        expect(buildManagedAuthContinuation({ returnTo: '/onboarding', acquisition, analyticsSessionId })).toEqual({
            returnTo: '/onboarding',
            acquisition,
            analyticsSessionId
        });
    });
});

describe('managed auth login binding', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('returns the continuation for the nonce this session started', async () => {
        const req = fakeRequest();
        const nonce = await startManagedAuthLogin(req, { returnTo: '/team/billing' });

        expect(consumeManagedAuthLogin(req, nonce)).toEqual({ returnTo: '/team/billing' });
    });

    it('accepts a nonce only once', async () => {
        const req = fakeRequest();
        const nonce = await startManagedAuthLogin(req, {});

        expect(consumeManagedAuthLogin(req, nonce)).toEqual({});
        expect(consumeManagedAuthLogin(req, nonce)).toBeNull();
    });

    it('rejects a session that started no login', () => {
        expect(consumeManagedAuthLogin(fakeRequest(), 'anything')).toBeNull();
    });

    it('rejects a nonce from another login and keeps the pending one', async () => {
        const req = fakeRequest();
        const nonce = await startManagedAuthLogin(req, { returnTo: '/a' });
        const other = await startManagedAuthLogin(fakeRequest(), {});

        expect(consumeManagedAuthLogin(req, other)).toBeNull();
        expect(consumeManagedAuthLogin(req, nonce)).toEqual({ returnTo: '/a' });
    });

    it('rejects a login older than ten minutes', async () => {
        vi.useFakeTimers();
        const req = fakeRequest();
        const nonce = await startManagedAuthLogin(req, {});
        vi.advanceTimersByTime(10 * 60 * 1000 + 1);

        expect(consumeManagedAuthLogin(req, nonce)).toBeNull();
    });
});
