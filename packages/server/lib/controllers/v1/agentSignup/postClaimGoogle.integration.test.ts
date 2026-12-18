import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { accountService, agentSignupService, productTracking, seeders, userService } from '@nangohq/shared';
import { nanoid } from '@nangohq/utils';

import { envs } from '../../../env.js';
import { runServer } from '../../../utils/tests.js';

import type { DBAgentSignup } from '@nangohq/types';

const workosMocks = vi.hoisted(() => {
    process.env['FLAG_MANAGED_AUTH_ENABLED'] = 'true';
    process.env['WORKOS_API_KEY'] = 'sk_test_123';
    process.env['WORKOS_CLIENT_ID'] = 'client_test_123';
    process.env['AUTH_ALLOW_SIGNUP'] = 'true';
    process.env['NANGO_SERVER_URL'] = 'http://localhost:3003';
    process.env['NANGO_PUBLIC_SERVER_URL'] = 'http://localhost:3003';

    return {
        getAuthorizationUrl: vi.fn(({ state }: { state: string }) => `https://workos.test/authorize?state=${state}`),
        authenticateWithCode: vi.fn(),
        authenticateWithEmailVerification: vi.fn()
    };
});

vi.mock('../../../clients/workos.client.js', () => ({
    getWorkOSClient: () => ({
        userManagement: {
            getAuthorizationUrl: workosMocks.getAuthorizationUrl,
            authenticateWithCode: workosMocks.authenticateWithCode,
            authenticateWithEmailVerification: workosMocks.authenticateWithEmailVerification
        }
    })
}));

const route = '/api/v1/agent-signup/claim/google';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`POST ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });
    beforeEach(() => {
        vi.clearAllMocks();
    });

    async function agentSignup() {
        return (await agentSignupService.createAgentSignup(db.knex, { agentName: 'claude-code' })).unwrap();
    }

    function sessionCookie(res: Response): string {
        const cookie = res.headers.getSetCookie()[0]?.split(';')[0];
        if (!cookie) {
            throw new Error('No session cookie');
        }
        return cookie;
    }

    function lastGoogleState(): string {
        const call = workosMocks.getAuthorizationUrl.mock.lastCall;
        if (!call) {
            throw new Error('No Google URL was requested');
        }
        return call[0].state;
    }

    async function startClaim(claimToken: string, cookie?: string) {
        const res = await api.fetch(route, {
            method: 'POST',
            body: { claim_token: claimToken, acquisition: { acquisition_utm_source: 'agent' } },
            ...(cookie ? { session: cookie } : {})
        });
        expect(res.res.status).toBe(200);
        return { cookie: cookie ?? sessionCookie(res.res), state: lastGoogleState() };
    }

    async function startGoogleSignin(cookie: string) {
        const res = await api.fetch('/api/v1/account/managed/signup', { method: 'POST', body: { provider: 'GoogleOAuth' }, session: cookie });
        expect(res.res.status).toBe(200);
        return lastGoogleState();
    }

    function googleUser(email: string) {
        return { user: { email, firstName: 'Ada', lastName: 'Lovelace' }, organizationId: undefined };
    }

    async function googleCallback({ cookie, state, email }: { cookie?: string; state: string; email: string }) {
        workosMocks.authenticateWithCode.mockResolvedValue(googleUser(email));
        return await fetch(`${api.url}/api/v1/login/callback?code=oauth_code_123&state=${encodeURIComponent(state)}`, {
            headers: cookie ? { cookie } : {},
            redirect: 'manual'
        });
    }

    it('joins the agent account and logs the user in', async () => {
        const { account, claimToken } = await agentSignup();
        const createAccount = vi.spyOn(accountService, 'createAccount');
        const email = `${nanoid()}@gmail.com`;

        const res = await googleCallback({ ...(await startClaim(claimToken)), email });

        expect(res.status).toBe(302);
        expect(res.headers.get('location')).toBe('http://localhost:3003/');
        expect(createAccount).not.toHaveBeenCalled();
        const user = await userService.getUserByEmail(email);
        expect(user).toMatchObject({ account_id: account.id, email_verified: true, account_discovery_pending: false });
        expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_by_user_id: user!.id });
        expect(await accountService.getAccountById(db.knex, account.id)).toMatchObject({ name: "Ada Lovelace's Team" });
        const me = await api.fetch('/api/v1/user', { method: 'GET', session: sessionCookie(res) });
        expect(me.res.status).toBe(200);
        createAccount.mockRestore();
    });

    it('keeps only the claim token hash in the session', async () => {
        const { claimToken } = await agentSignup();

        await startClaim(claimToken);

        const sessionsHolding = (value: string) => db.knex('_nango_sessions').whereRaw('sess::text like ?', [`%${value}%`]);
        expect(await sessionsHolding(agentSignupService.hashClaimToken(claimToken))).toHaveLength(1);
        expect(await sessionsHolding(claimToken)).toHaveLength(0);
    });

    it('tracks the claim as a Google signup', async () => {
        const { claimToken } = await agentSignup();
        const track = vi.spyOn(productTracking, 'track');

        await googleCallback({ ...(await startClaim(claimToken)), email: `${nanoid()}@example.com` });

        expect(track.mock.calls.map(([event]) => event.name)).toStrictEqual(['auth:user_create', 'auth:account_create', 'auth:agent_signup_claim']);
        expect(track).toHaveBeenCalledWith(expect.objectContaining({ name: 'auth:user_create', eventProperties: { method: 'google' } }));
        expect(track).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'auth:account_create', eventProperties: expect.objectContaining({ acquisition_utm_source: 'agent' }) })
        );
        expect(track).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'auth:agent_signup_claim', eventProperties: { method: 'google', agent_name: 'claude-code' } })
        );
        track.mockRestore();
    });

    it.each([
        { state: 'expired', code: 'claim_expired' },
        { state: 'claimed', code: 'already_claimed' },
        { state: 'unknown', code: 'invalid_claim_token' }
    ] as const)('sends a $state claim link back to the claim page', async ({ state, code }) => {
        const { signup, claimToken } = await agentSignup();
        if (state === 'expired') {
            await db
                .knex<DBAgentSignup>('agent_signups')
                .where({ id: signup.id })
                .update({ expires_at: new Date(Date.now() - 1000) });
        } else if (state === 'claimed') {
            await googleCallback({ ...(await startClaim(claimToken)), email: `${nanoid()}@example.com` });
        }
        const email = `${nanoid()}@example.com`;

        const res = await googleCallback({ ...(await startClaim(state === 'unknown' ? 'unknown' : claimToken)), email });

        expect(res.status).toBe(302);
        expect(res.headers.get('location')).toBe(`http://localhost:3003/claim/error?error=${code}`);
        expect(await userService.getUserByEmail(email)).toBeNull();
    });

    it('refuses an email that already has a user', async () => {
        const { claimToken } = await agentSignup();
        const { user } = await seeders.seedAccountEnvAndUser();

        const res = await googleCallback({ ...(await startClaim(claimToken)), email: user.email });

        expect(res.headers.get('location')).toBe('http://localhost:3003/claim/error?error=user_already_exists');
        expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_at: null });
    });

    it('refuses a claim started before signup was disabled', async () => {
        const { claimToken } = await agentSignup();
        const email = `${nanoid()}@example.com`;
        const started = await startClaim(claimToken);
        envs.AUTH_ALLOW_SIGNUP = false;

        try {
            const res = await googleCallback({ ...started, email });

            expect(res.headers.get('location')).toBe('http://localhost:3003/claim/error?error=forbidden');
            expect(await userService.getUserByEmail(email)).toBeNull();
            expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_at: null });
        } finally {
            envs.AUTH_ALLOW_SIGNUP = true;
        }
    });

    it('refuses a disposable email', async () => {
        const { claimToken } = await agentSignup();
        const email = `${nanoid()}@mailinator.com`;

        const res = await googleCallback({ ...(await startClaim(claimToken)), email });

        expect(res.headers.get('location')).toBe('http://localhost:3003/claim/error?error=disposable_email');
        expect(await userService.getUserByEmail(email)).toBeNull();
    });

    it('never claims in a Google sign-in that did not start from the claim link', async () => {
        const { account, claimToken } = await agentSignup();
        const { cookie } = await startClaim(claimToken);
        const signinState = await startGoogleSignin(cookie);
        const email = `${nanoid()}@example.com`;

        const res = await googleCallback({ cookie, state: signinState, email });

        expect(res.headers.get('location')).toBe('http://localhost:3003/onboarding/account-discovery');
        const user = await userService.getUserByEmail(email);
        expect(user).not.toBeNull();
        expect(user?.account_id).not.toBe(account.id);
        expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_at: null });
    });

    it('ends a claim when another Google sign-in completes in the same session', async () => {
        const { claimToken } = await agentSignup();
        const { cookie, state: claimState } = await startClaim(claimToken);
        const signin = await googleCallback({ cookie, state: await startGoogleSignin(cookie), email: `${nanoid()}@example.com` });
        const claimEmail = `${nanoid()}@example.com`;

        const res = await googleCallback({ cookie: sessionCookie(signin), state: claimState, email: claimEmail });

        expect(res.headers.get('location')).toBe('http://localhost:3003/claim/error?error=claim_session_expired');
        expect(await userService.getUserByEmail(claimEmail)).toBeNull();
        expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_at: null });
    });

    it('keeps a claim going when a Google sign-in starts in the same session', async () => {
        const { account, claimToken } = await agentSignup();
        const { cookie, state: claimState } = await startClaim(claimToken);
        await startGoogleSignin(cookie);
        const email = `${nanoid()}@example.com`;

        const res = await googleCallback({ cookie, state: claimState, email });

        expect(res.headers.get('location')).toBe('http://localhost:3003/');
        expect(await userService.getUserByEmail(email)).toMatchObject({ account_id: account.id });
    });

    it('refuses a claim whose session is gone', async () => {
        const { claimToken } = await agentSignup();
        const { state } = await startClaim(claimToken);
        const email = `${nanoid()}@example.com`;

        const res = await googleCallback({ state, email });

        expect(res.headers.get('location')).toBe('http://localhost:3003/claim/error?error=claim_session_expired');
        expect(await userService.getUserByEmail(email)).toBeNull();
    });

    it("refuses a forged state sent to someone else's browser, and leaves their claim working", async () => {
        const { account, claimToken } = await agentSignup();
        const { cookie, state } = await startClaim(claimToken);
        const forgedState = Buffer.from(JSON.stringify({ agentSignupClaimNonce: 'forged' })).toString('base64');
        const attackerEmail = `${nanoid()}@example.com`;

        const forged = await googleCallback({ cookie, state: forgedState, email: attackerEmail });

        expect(forged.headers.get('location')).toBe('http://localhost:3003/claim/error?error=claim_session_expired');
        expect(await userService.getUserByEmail(attackerEmail)).toBeNull();
        const email = `${nanoid()}@example.com`;
        await googleCallback({ cookie, state, email });
        expect(await userService.getUserByEmail(email)).toMatchObject({ account_id: account.id });
    });

    it('claims only the latest of two claims started in the same browser', async () => {
        const first = await agentSignup();
        const second = await agentSignup();
        const { cookie, state: firstState } = await startClaim(first.claimToken);
        const { state: secondState } = await startClaim(second.claimToken, cookie);

        const firstRes = await googleCallback({ cookie, state: firstState, email: `${nanoid()}@example.com` });
        const email = `${nanoid()}@example.com`;
        await googleCallback({ cookie, state: secondState, email });

        expect(firstRes.headers.get('location')).toBe('http://localhost:3003/claim/error?error=claim_session_expired');
        expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, first.claimToken)).toMatchObject({ claimed_at: null });
        expect(await userService.getUserByEmail(email)).toMatchObject({ account_id: second.account.id });
    });

    it('claims after Google asks the user to verify their email', async () => {
        const { account, claimToken } = await agentSignup();
        const { cookie, state } = await startClaim(claimToken);
        const email = `${nanoid()}@example.com`;
        workosMocks.authenticateWithCode.mockRejectedValue({
            rawData: {
                code: 'email_verification_required',
                pending_authentication_token: 'pending_token_123',
                email,
                email_verification_id: 'email_verification_123'
            }
        });
        workosMocks.authenticateWithEmailVerification.mockResolvedValue(googleUser(email));

        const callback = await fetch(`${api.url}/api/v1/login/callback?code=oauth_code_123&state=${encodeURIComponent(state)}`, {
            headers: { cookie },
            redirect: 'manual'
        });
        expect(callback.headers.get('location')).toBe('http://localhost:3003/signin/verify');
        const verification = await api.fetch('/api/v1/account/managed/verification', { method: 'POST', session: cookie, body: { code: '123456' } });

        expect(verification.json).toStrictEqual({ data: { url: 'http://localhost:3003/' } });
        const user = await userService.getUserByEmail(email);
        expect(user).toMatchObject({ account_id: account.id });
        expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_by_user_id: user!.id });
    });

    it('requires a claim token', async () => {
        // @ts-expect-error invalid body on purpose
        const res = await api.fetch(route, { method: 'POST', body: {} });

        expect(res.res.status).toBe(400);
        expect(res.json).toMatchObject({ error: { code: 'invalid_body' } });
    });
});
