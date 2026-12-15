import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { accountService, agentSignupService, productTracking, seeders, userService } from '@nangohq/shared';
import { nanoid } from '@nangohq/utils';

import { envs } from '../../../env.js';
import { sendVerificationEmail } from '../../../helpers/email.js';
import { isSuccess, runServer } from '../../../utils/tests.js';

import type * as emailHelpers from '../../../helpers/email.js';
import type { DBAgentSignup } from '@nangohq/types';

vi.mock('../../../helpers/email.js', async (importActual) => ({
    ...(await importActual<typeof emailHelpers>()),
    sendVerificationEmail: vi.fn(() => Promise.resolve())
}));

const route = '/api/v1/agent-signup/claim';
const password = 'aZ1-foobar!!';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`POST ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    async function agentSignup() {
        return (await agentSignupService.createAgentSignup(db.knex, { agentName: 'claude-code' })).unwrap();
    }

    it('joins the agent account instead of creating one', async () => {
        const { account, claimToken } = await agentSignup();
        const createAccount = vi.spyOn(accountService, 'createAccount');
        const email = `${nanoid()}@gmail.com`;

        const res = await api.fetch(route, { method: 'POST', body: { claim_token: claimToken, email, name: 'Ada', password } });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.data.verified).toBe(false);
        expect(res.res.headers.getSetCookie()).toHaveLength(0);
        expect(createAccount).not.toHaveBeenCalled();
        const user = await userService.getUserByEmail(email);
        expect(user).toMatchObject({ account_id: account.id, email_verified: false, account_discovery_pending: false });
        expect(sendVerificationEmail).toHaveBeenCalledWith(email, 'Ada', user!.email_verification_token);
        expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_by_user_id: user!.id });
        expect(await accountService.getAccountById(db.knex, account.id)).toMatchObject({ name: "Ada's Team" });
        createAccount.mockRestore();
    });

    it('keeps the claim when the verification email fails', async () => {
        const { claimToken } = await agentSignup();
        vi.mocked(sendVerificationEmail).mockRejectedValueOnce(new Error('email provider down'));
        const email = `${nanoid()}@example.com`;

        const res = await api.fetch(route, { method: 'POST', body: { claim_token: claimToken, email, name: 'Ada', password } });

        expect(res.res.status).toBe(200);
        const user = await userService.getUserByEmail(email);
        isSuccess(res.json);
        expect(res.json.data.uuid).toBe(user!.uuid);
        expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_by_user_id: user!.id });
    });

    it('tracks the account as created at claim', async () => {
        const { account, claimToken } = await agentSignup();
        const track = vi.spyOn(productTracking, 'track');

        const res = await api.fetch(route, {
            method: 'POST',
            body: { claim_token: claimToken, email: `${nanoid()}@example.com`, name: 'Ada', password, acquisition: { acquisition_utm_source: 'agent' } }
        });

        expect(res.res.status).toBe(200);
        expect(track.mock.calls.map(([event]) => event.name)).toStrictEqual(['auth:user_create', 'auth:account_create', 'auth:agent_signup_claim']);
        expect(track).toHaveBeenCalledWith(
            expect.objectContaining({
                name: 'auth:account_create',
                team: expect.objectContaining({ id: account.id }),
                eventProperties: expect.objectContaining({ acquisition_utm_source: 'agent' })
            })
        );
        expect(track).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'auth:agent_signup_claim', eventProperties: { method: 'password', agent_name: 'claude-code' } })
        );
        track.mockRestore();
    });

    it.each([
        { state: 'expired', code: 'claim_expired' },
        { state: 'claimed', code: 'already_claimed' },
        { state: 'unknown', code: 'invalid_claim_token' }
    ] as const)('refuses a $state claim link', async ({ state, code }) => {
        const { signup, claimToken } = await agentSignup();
        if (state === 'expired') {
            await db
                .knex<DBAgentSignup>('agent_signups')
                .where({ id: signup.id })
                .update({ expires_at: new Date(Date.now() - 1000) });
        } else if (state === 'claimed') {
            const first = await api.fetch(route, {
                method: 'POST',
                body: { claim_token: claimToken, email: `${nanoid()}@example.com`, name: 'Ada', password }
            });
            expect(first.res.status).toBe(200);
        }
        const email = `${nanoid()}@example.com`;

        const res = await api.fetch(route, {
            method: 'POST',
            body: { claim_token: state === 'unknown' ? 'unknown' : claimToken, email, name: 'Ada', password }
        });

        expect(res.res.status).toBe(400);
        expect(res.json).toMatchObject({ error: { code } });
        expect(await userService.getUserByEmail(email)).toBeNull();
    });

    it('refuses an email that already has a user', async () => {
        const { claimToken } = await agentSignup();
        const { user } = await seeders.seedAccountEnvAndUser();

        const res = await api.fetch(route, { method: 'POST', body: { claim_token: claimToken, email: user.email, name: 'Ada', password } });

        expect(res.res.status).toBe(400);
        expect(res.json).toMatchObject({ error: { code: 'user_already_exists' } });
        expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_at: null });
    });

    it('refuses to claim when signup is disabled', async () => {
        const { claimToken } = await agentSignup();
        const email = `${nanoid()}@example.com`;
        envs.AUTH_ALLOW_SIGNUP = false;

        try {
            const res = await api.fetch(route, { method: 'POST', body: { claim_token: claimToken, email, name: 'Ada', password } });

            expect(res.res.status).toBe(403);
            expect(res.json).toMatchObject({ error: { code: 'forbidden' } });
            expect(await userService.getUserByEmail(email)).toBeNull();
            expect(await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_at: null });
        } finally {
            envs.AUTH_ALLOW_SIGNUP = true;
        }
    });

    it('refuses a disposable email', async () => {
        const { claimToken } = await agentSignup();

        const res = await api.fetch(route, { method: 'POST', body: { claim_token: claimToken, email: `${nanoid()}@mailinator.com`, name: 'Ada', password } });

        expect(res.res.status).toBe(400);
        expect(res.json).toMatchObject({ error: { code: 'disposable_email' } });
    });

    it('requires a claim token', async () => {
        const res = await api.fetch(route, {
            method: 'POST',
            // @ts-expect-error invalid body on purpose
            body: { email: `${nanoid()}@example.com`, name: 'Ada', password }
        });

        expect(res.res.status).toBe(400);
        expect(res.json).toMatchObject({ error: { code: 'invalid_body' } });
    });
});
