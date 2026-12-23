import { afterEach, describe, expect, it, vi } from 'vitest';

import * as featureFlags from '@nangohq/feature-flags';

import { computeBindingToken, CONNECT_SESSION_BINDING_COOKIE, resolveBindingKey } from '../utils/connectSessionBinding.js';
import { connectSessionBrowserBinding } from './connectSessionBinding.middleware.js';

import type { RequestLocals } from '../utils/express.js';
import type { ConnectSession, DBTeam } from '@nangohq/types';
import type { NextFunction, Request, Response } from 'express';

const mockEnvs = vi.hoisted(() => ({ NANGO_CONNECT_SESSION_BINDING_SECRET: 'test-secret' as string | undefined }));
vi.mock('../env.js', () => ({
    envs: mockEnvs,
    dek: { get: () => '' }
}));

// Keep the test free of the shared package's import graph; only the error reply shape matters here.
vi.mock('@nangohq/shared', () => ({
    errorManager: {
        errRes: (res: { status: (code: number) => { send: (body: unknown) => void } }, type: string) => {
            res.status(type === 'connect_session_browser_mismatch' ? 401 : 500).send({ error: { code: type } });
        }
    }
}));

const account = { id: 1, uuid: '00000000-0000-4000-8000-000000000000' } as DBTeam;
const connectSession = { id: 42 } as ConnectSession;
const key = resolveBindingKey({ secret: 'test-secret', dek: '' })!;

async function run({ locals, cookies, cookieHeader }: { locals: Partial<RequestLocals>; cookies?: Record<string, string>; cookieHeader?: string }) {
    const cookie =
        cookieHeader ??
        (cookies
            ? Object.entries(cookies)
                  .map(([name, value]) => `${name}=${value}`)
                  .join('; ')
            : undefined);
    const req = { headers: { cookie }, get: () => undefined } as unknown as Request;
    const res = {
        locals,
        status: vi.fn().mockReturnThis(),
        send: vi.fn().mockReturnThis()
    };
    const next = vi.fn();

    await connectSessionBrowserBinding(req, res as unknown as Response<any, Partial<RequestLocals>>, next as unknown as NextFunction);

    const sent = res.send.mock.lastCall?.[0] as { error: { code: string } } | undefined;
    return { next, status: res.status, code: sent?.error.code };
}

function flag(enabled: boolean) {
    vi.spyOn(featureFlags, 'getFlags').mockReturnValue({
        isConnectSessionBrowserBindingEnabled: () => Promise.resolve(enabled)
    } as unknown as featureFlags.Flags);
}

describe('connectSessionBrowserBinding', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        mockEnvs.NANGO_CONNECT_SESSION_BINDING_SECRET = 'test-secret';
    });

    it('fails closed with 500 when the flag is on and no signing key is available', async () => {
        flag(true);
        mockEnvs.NANGO_CONNECT_SESSION_BINDING_SECRET = undefined;
        const cookies = { [CONNECT_SESSION_BINDING_COOKIE]: computeBindingToken({ key, sessionId: 42 }) };
        const { next, status, code } = await run({ locals: { authType: 'connectSession', account, connectSession }, cookies });
        expect(next).not.toHaveBeenCalled();
        expect(status).toHaveBeenCalledWith(500);
        expect(code).toBe('connect_session_browser_binding_unavailable');
    });

    it('lets the request through when the flag is off and no signing key is available', async () => {
        flag(false);
        mockEnvs.NANGO_CONNECT_SESSION_BINDING_SECRET = undefined;
        const { next, status } = await run({ locals: { authType: 'connectSession', account, connectSession } });
        expect(next).toHaveBeenCalled();
        expect(status).not.toHaveBeenCalled();
    });

    it('passes through requests that are not connect-session authenticated', async () => {
        flag(true);
        const { next, status } = await run({ locals: { authType: 'publicKey', account } });
        expect(next).toHaveBeenCalled();
        expect(status).not.toHaveBeenCalled();
    });

    it('passes through when the flag is off, even without a cookie', async () => {
        flag(false);
        const { next, status } = await run({ locals: { authType: 'connectSession', account, connectSession } });
        expect(next).toHaveBeenCalled();
        expect(status).not.toHaveBeenCalled();
    });

    it('passes through when the flag is off and the cookie belongs to another session', async () => {
        flag(false);
        const cookies = { [CONNECT_SESSION_BINDING_COOKIE]: computeBindingToken({ key, sessionId: 43 }) };
        const { next, status } = await run({ locals: { authType: 'connectSession', account, connectSession }, cookies });
        expect(next).toHaveBeenCalled();
        expect(status).not.toHaveBeenCalled();
    });

    it('does not read the flag when the cookie matches', async () => {
        const isEnabled = vi.fn();
        vi.spyOn(featureFlags, 'getFlags').mockReturnValue({ isConnectSessionBrowserBindingEnabled: isEnabled } as unknown as featureFlags.Flags);
        const cookies = { [CONNECT_SESSION_BINDING_COOKIE]: computeBindingToken({ key, sessionId: 42 }) };
        const { next } = await run({ locals: { authType: 'connectSession', account, connectSession }, cookies });
        expect(next).toHaveBeenCalled();
        expect(isEnabled).not.toHaveBeenCalled();
    });

    it('rejects with 401 when the flag is on and the cookie is missing', async () => {
        flag(true);
        const { next, status, code } = await run({ locals: { authType: 'connectSession', account, connectSession } });
        expect(next).not.toHaveBeenCalled();
        expect(status).toHaveBeenCalledWith(401);
        expect(code).toBe('connect_session_browser_mismatch');
    });

    it('rejects with 401 when the cookie was issued for another session', async () => {
        flag(true);
        const cookies = { [CONNECT_SESSION_BINDING_COOKIE]: computeBindingToken({ key, sessionId: 43 }) };
        const { next, status, code } = await run({ locals: { authType: 'connectSession', account, connectSession }, cookies });
        expect(next).not.toHaveBeenCalled();
        expect(status).toHaveBeenCalledWith(401);
        expect(code).toBe('connect_session_browser_mismatch');
    });

    it('passes when one of several cookies with the binding name matches', async () => {
        flag(true);
        const other = computeBindingToken({ key, sessionId: 43 });
        const match = computeBindingToken({ key, sessionId: 42 });
        const { next, status } = await run({
            locals: { authType: 'connectSession', account, connectSession },
            cookieHeader: `session=abc; ${CONNECT_SESSION_BINDING_COOKIE}=${other}; ${CONNECT_SESSION_BINDING_COOKIE}=${match}`
        });
        expect(next).toHaveBeenCalled();
        expect(status).not.toHaveBeenCalled();
    });

    it('passes through when the cookie matches the session', async () => {
        flag(true);
        const cookies = { [CONNECT_SESSION_BINDING_COOKIE]: computeBindingToken({ key, sessionId: 42 }) };
        const { next, status } = await run({ locals: { authType: 'connectSession', account, connectSession }, cookies });
        expect(next).toHaveBeenCalled();
        expect(status).not.toHaveBeenCalled();
    });
});
