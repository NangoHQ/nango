import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';
import { Err } from '@nangohq/utils';

import { seedUser } from '../seeders/user.seeder.js';
import accountService from './account.service.js';
import {
    AGENT_SETUP_KEY_NAME,
    AgentSignupClaimError,
    claimAgentSignup,
    claimAgentSignupWithNewUser,
    createAgentSignup,
    getAgentSignupByClaimToken,
    getAgentSignupState,
    hasClaimedAgentSignup,
    hashClaimToken
} from './agent-signup.service.js';
import customerKeyService from './customerKey.service.js';
import userService from './user.service.js';

import type { ClaimingUser } from './agent-signup.service.js';
import type { DBAgentSignup, DBTeam } from '@nangohq/types';

describe('Agent signup service', () => {
    beforeAll(async () => {
        await multipleMigrations();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    async function signUp(agentName: string | null = 'claude-code') {
        return (await createAgentSignup(db.knex, { agentName })).unwrap();
    }

    async function expire(signup: DBAgentSignup) {
        await db
            .knex<DBAgentSignup>('agent_signups')
            .where({ id: signup.id })
            .update({ expires_at: new Date(Date.now() - 1000) });
    }

    function claimingUser(): ClaimingUser {
        return { email: `${crypto.randomUUID()}@gmail.com`, name: 'Ada', email_verified: false, role: 'administrator' };
    }

    function claimRefusal(result: Awaited<ReturnType<typeof claimAgentSignupWithNewUser>>) {
        if (result.isOk()) {
            return null;
        }
        return result.error instanceof AgentSignupClaimError ? result.error.reason : result.error;
    }

    describe('createAgentSignup', () => {
        it('creates an account with a placeholder name and an expiring dev key', async () => {
            const { account, environment, apiKey, signup, claimToken } = await signUp();

            expect(account.name).toBe("Agent's Team");
            expect(environment.name).toBe('dev');
            expect(apiKey.display_name).toBe(AGENT_SETUP_KEY_NAME);
            expect(apiKey.scopes).toEqual(['environment:*']);
            expect(apiKey.expires_at).toEqual(signup.expires_at);
            expect(signup).toMatchObject({
                account_id: account.id,
                customer_key_id: apiKey.id,
                agent_name: 'claude-code',
                claimed_at: null,
                claimed_by_user_id: null
            });
            expect(signup.claim_token_hash).not.toContain(claimToken);
        });

        it('expires the signup and its key 7 days after creation', async () => {
            const before = Date.now();
            const { signup } = await signUp();

            const sevenDays = 7 * 24 * 60 * 60 * 1000;
            expect(signup.expires_at.getTime()).toBeGreaterThanOrEqual(before + sevenDays);
            expect(signup.expires_at.getTime()).toBeLessThanOrEqual(Date.now() + sevenDays);
        });

        it('returns a key that authenticates to the dev environment', async () => {
            const { environment, apiKey } = await signUp();

            const context = await accountService.getAccountContextByApiKey({ secretKey: apiKey.secret });
            expect(context?.environment?.id).toBe(environment.id);
        });

        it('accepts a missing agent name', async () => {
            const { signup } = await signUp(null);

            expect(signup.agent_name).toBeNull();
        });

        it('leaves no account behind when a later step fails', async () => {
            const createAccount = vi.spyOn(accountService, 'createAccount');
            const createApiKey = customerKeyService.createApiKey.bind(customerKeyService);
            vi.spyOn(customerKeyService, 'createApiKey').mockImplementation(async (trx, opts) =>
                opts.displayName === AGENT_SETUP_KEY_NAME ? Err(new Error('boom')) : createApiKey(trx, opts)
            );

            const result = await createAgentSignup(db.knex, { agentName: 'claude-code' });

            expect(result.isErr()).toBe(true);
            const createdAccount = (await createAccount.mock.results[0]?.value) as DBTeam | null;
            if (!createdAccount) {
                throw new Error('createAccount was not called');
            }
            expect(await db.knex('_nango_accounts').where({ id: createdAccount.id }).first()).toBeUndefined();
        });
    });

    describe('getAgentSignupByClaimToken', () => {
        it('finds a signup by its claim token', async () => {
            const { signup, claimToken } = await signUp();

            expect(await getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ id: signup.id });
        });

        it('returns null for an unknown token', async () => {
            expect(await getAgentSignupByClaimToken(db.knex, 'unknown')).toBeNull();
        });
    });

    describe('claimAgentSignup', () => {
        it('marks the signup as claimed by the user', async () => {
            const { account, claimToken } = await signUp();
            const user = await seedUser(account.id);

            const claimed = await claimAgentSignup(db.knex, { claimToken, userId: user.id });

            expect(claimed?.claimed_by_user_id).toBe(user.id);
            expect(claimed?.claimed_at).toBeInstanceOf(Date);
        });

        it('refuses a signup that was already claimed', async () => {
            const { account, claimToken } = await signUp();
            const first = await seedUser(account.id);
            const second = await seedUser(account.id);

            await claimAgentSignup(db.knex, { claimToken, userId: first.id });

            expect(await claimAgentSignup(db.knex, { claimToken, userId: second.id })).toBeNull();
            expect(await getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_by_user_id: first.id });
        });

        it('refuses an expired signup', async () => {
            const { account, signup, claimToken } = await signUp();
            const user = await seedUser(account.id);
            await expire(signup);

            expect(await claimAgentSignup(db.knex, { claimToken, userId: user.id })).toBeNull();
        });

        it('refuses a user from another account', async () => {
            const { claimToken } = await signUp();
            const { account: otherAccount } = await signUp();
            const outsider = await seedUser(otherAccount.id);

            expect(await claimAgentSignup(db.knex, { claimToken, userId: outsider.id })).toBeNull();
            expect(await getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_at: null });
        });

        it('refuses an unknown token', async () => {
            const { account } = await signUp();
            const user = await seedUser(account.id);

            expect(await claimAgentSignup(db.knex, { claimToken: 'unknown', userId: user.id })).toBeNull();
        });

        it('lets only one of two concurrent claims win', async () => {
            const { account, claimToken } = await signUp();
            const users = [await seedUser(account.id), await seedUser(account.id)];

            const results = await Promise.all(
                users.map((user) =>
                    db.knex.transaction(async (trx) => {
                        const claimed = await claimAgentSignup(trx, { claimToken, userId: user.id });
                        await new Promise((resolve) => setTimeout(resolve, 100));
                        return claimed;
                    })
                )
            );

            const winners = results.filter((claimed) => claimed !== null);
            expect(winners).toHaveLength(1);
            expect(await getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_by_user_id: winners[0]?.claimed_by_user_id });
        });
    });

    describe('getAgentSignupState', () => {
        const now = new Date('2026-12-10T12:00:00.000Z');
        const future = new Date('2026-12-11T12:00:00.000Z');
        const past = new Date('2026-12-09T12:00:00.000Z');

        it('is unclaimed before it expires', () => {
            expect(getAgentSignupState({ claimed_at: null, expires_at: future }, now)).toBe('unclaimed');
        });

        it('is expired after it expires', () => {
            expect(getAgentSignupState({ claimed_at: null, expires_at: past }, now)).toBe('expired');
        });

        it('stays claimed after it expires', () => {
            expect(getAgentSignupState({ claimed_at: past, expires_at: past }, now)).toBe('claimed');
        });
    });

    describe('claimAgentSignupWithNewUser', () => {
        it('creates the user in the agent account, claims the signup and renames the account', async () => {
            const { account, claimToken } = await signUp();
            const user = claimingUser();

            const {
                account: claimedAccount,
                user: createdUser,
                signup
            } = (await claimAgentSignupWithNewUser(db.knex, { claimTokenHash: hashClaimToken(claimToken), user })).unwrap();

            expect(createdUser).toMatchObject({ email: user.email, account_id: account.id, email_verified: false, account_discovery_pending: false });
            expect(createdUser.email_verification_token).toEqual(expect.any(String));
            expect(signup.claimed_by_user_id).toBe(createdUser.id);
            expect(claimedAccount).toMatchObject({ id: account.id, name: "Ada's Team" });
        });

        it('refuses an unknown token', async () => {
            const user = claimingUser();

            expect(claimRefusal(await claimAgentSignupWithNewUser(db.knex, { claimTokenHash: hashClaimToken('unknown'), user }))).toBe('not_found');
            expect(await userService.getUserByEmail(user.email)).toBeNull();
        });

        it('refuses an expired signup without creating the user', async () => {
            const { signup, claimToken } = await signUp();
            await expire(signup);
            const user = claimingUser();

            expect(claimRefusal(await claimAgentSignupWithNewUser(db.knex, { claimTokenHash: hashClaimToken(claimToken), user }))).toBe('expired');
            expect(await userService.getUserByEmail(user.email)).toBeNull();
        });

        it('refuses a signup that was already claimed', async () => {
            const { claimToken } = await signUp();
            (await claimAgentSignupWithNewUser(db.knex, { claimTokenHash: hashClaimToken(claimToken), user: claimingUser() })).unwrap();
            const user = claimingUser();

            expect(claimRefusal(await claimAgentSignupWithNewUser(db.knex, { claimTokenHash: hashClaimToken(claimToken), user }))).toBe('claimed');
            expect(await userService.getUserByEmail(user.email)).toBeNull();
        });

        it('lets only one of two concurrent claims create a user', async () => {
            const { account, claimToken } = await signUp();
            const createUser = userService.createUser.bind(userService);
            vi.spyOn(userService, 'createUser').mockImplementation(async (args) => {
                await new Promise((resolve) => setTimeout(resolve, 100));
                return createUser(args);
            });

            const results = await Promise.all(
                [claimingUser(), claimingUser()].map((user) => claimAgentSignupWithNewUser(db.knex, { claimTokenHash: hashClaimToken(claimToken), user }))
            );

            expect(results.map(claimRefusal).sort()).toEqual(['claimed', null]);
            expect(await userService.countUsers(account.id)).toBe(1);
        });

        it('rolls back the user and the claim when a later step fails', async () => {
            const { claimToken } = await signUp();
            vi.spyOn(accountService, 'renameAfterUser').mockResolvedValueOnce(null);
            const user = claimingUser();

            expect(claimRefusal(await claimAgentSignupWithNewUser(db.knex, { claimTokenHash: hashClaimToken(claimToken), user }))).toBeInstanceOf(Error);
            expect(await userService.getUserByEmail(user.email)).toBeNull();
            expect(await getAgentSignupByClaimToken(db.knex, claimToken)).toMatchObject({ claimed_at: null });
        });
    });

    describe('hasClaimedAgentSignup', () => {
        it('is true only for the user who claimed a signup', async () => {
            const { account, claimToken } = await signUp();
            const { user } = (await claimAgentSignupWithNewUser(db.knex, { claimTokenHash: hashClaimToken(claimToken), user: claimingUser() })).unwrap();
            const colleague = await seedUser(account.id);

            expect(await hasClaimedAgentSignup(db.knex, user.id)).toBe(true);
            expect(await hasClaimedAgentSignup(db.knex, colleague.id)).toBe(false);
        });
    });
});
