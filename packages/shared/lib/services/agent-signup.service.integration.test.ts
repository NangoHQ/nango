import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';
import { Err } from '@nangohq/utils';

import { seedUser } from '../seeders/user.seeder.js';
import accountService from './account.service.js';
import { AGENT_SETUP_KEY_NAME, claimAgentSignup, createAgentSignup, getAgentSignupByClaimToken } from './agent-signup.service.js';
import customerKeyService from './customerKey.service.js';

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
            await db
                .knex<DBAgentSignup>('agent_signups')
                .where({ id: signup.id })
                .update({ expires_at: new Date(Date.now() - 1000) });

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
});
