import crypto from 'node:crypto';

import { Err, Ok } from '@nangohq/utils';

import accountService from './account.service.js';
import customerKeyService from './customerKey.service.js';
import userService from './user.service.js';

import type { Knex } from '@nangohq/database';
import type { AgentSignupClaimState, DBAgentSignup, DBCustomerKey, DBEnvironment, DBTeam, DBUser, Result } from '@nangohq/types';

const TABLE = 'agent_signups';
const AGENT_SIGNUP_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const PLACEHOLDER_ACCOUNT_NAME = 'Agent';
const AGENT_ENVIRONMENT_NAME = 'dev';
export const AGENT_SETUP_KEY_NAME = 'Agent setup key';

export interface CreatedAgentSignup {
    account: DBTeam;
    environment: Pick<DBEnvironment, 'id' | 'uuid' | 'name'>;
    apiKey: DBCustomerKey;
    signup: DBAgentSignup;
    claimToken: string;
}

export async function createAgentSignup(db: Knex, { agentName }: { agentName: string | null }): Promise<Result<CreatedAgentSignup>> {
    try {
        const created = await db.transaction(async (trx) => {
            const account = await accountService.createAccount({ name: PLACEHOLDER_ACCOUNT_NAME, isSignup: false, trx });
            if (!account) {
                throw new Error('failed_to_create_account');
            }

            const environment = await trx<DBEnvironment>('_nango_environments')
                .select('id', 'uuid', 'name')
                .where({ account_id: account.id, name: AGENT_ENVIRONMENT_NAME, deleted: false })
                .first();
            if (!environment) {
                throw new Error('missing_agent_environment');
            }

            const expiresAt = new Date(Date.now() + AGENT_SIGNUP_LIFETIME_MS);
            const apiKey = await customerKeyService.createApiKey(trx, {
                accountId: account.id,
                environmentId: environment.id,
                displayName: AGENT_SETUP_KEY_NAME,
                expiresAt
            });
            if (apiKey.isErr()) {
                throw apiKey.error;
            }

            const claimToken = crypto.randomBytes(32).toString('base64url');
            const [signup] = await trx<DBAgentSignup>(TABLE)
                .insert({
                    account_id: account.id,
                    customer_key_id: apiKey.value.id,
                    agent_name: agentName,
                    claim_token_hash: hashClaimToken(claimToken),
                    expires_at: expiresAt
                })
                .returning('*');
            if (!signup) {
                throw new Error('failed_to_create_agent_signup');
            }

            return { account, environment, apiKey: apiKey.value, signup, claimToken };
        });
        return Ok(created);
    } catch (err) {
        return Err(new Error('failed_to_create_agent_signup', { cause: err }));
    }
}

export async function getAgentSignupByClaimToken(db: Knex, claimToken: string): Promise<DBAgentSignup | null> {
    const signup = await db<DBAgentSignup>(TABLE)
        .where({ claim_token_hash: hashClaimToken(claimToken) })
        .first();
    return signup ?? null;
}

/**
 * Returns null when the token is unknown, already claimed or expired, or when the user doesn't belong to the agent's account.
 */
export async function claimAgentSignup(trx: Knex, { claimToken, userId }: { claimToken: string; userId: number }): Promise<DBAgentSignup | null> {
    return await claimAgentSignupByHash(trx, { claimTokenHash: hashClaimToken(claimToken), userId });
}

async function claimAgentSignupByHash(trx: Knex, { claimTokenHash, userId }: { claimTokenHash: string; userId: number }): Promise<DBAgentSignup | null> {
    const [claimed] = await trx<DBAgentSignup>(TABLE)
        .update({ claimed_at: trx.fn.now(), claimed_by_user_id: userId, updated_at: trx.fn.now() })
        .where({ claim_token_hash: claimTokenHash })
        .whereNull('claimed_at')
        .where('expires_at', '>', trx.fn.now())
        .whereExists(
            trx('_nango_users')
                .select(trx.raw('1'))
                .where('_nango_users.id', userId)
                .where('_nango_users.account_id', trx.ref(`${TABLE}.account_id`))
        )
        .returning('*');
    return claimed ?? null;
}

export function getAgentSignupState(signup: Pick<DBAgentSignup, 'claimed_at' | 'expires_at'>, now = new Date()): AgentSignupClaimState {
    if (signup.claimed_at) {
        return 'claimed';
    }
    return signup.expires_at > now ? 'unclaimed' : 'expired';
}

export class AgentSignupClaimError extends Error {
    constructor(public readonly reason: 'not_found' | Exclude<AgentSignupClaimState, 'unclaimed'>) {
        super(`agent_signup_claim_refused: ${reason}`);
        this.name = 'AgentSignupClaimError';
    }
}

export interface ClaimingUser {
    email: string;
    name: string;
    hashed_password?: string;
    salt?: string;
    email_verified: boolean;
    role: DBUser['role'];
}

export interface ClaimedAgentSignup {
    account: DBTeam;
    user: DBUser;
    signup: DBAgentSignup;
}

/**
 * Creates the user in the agent's account, claims the signup and renames the account after the user, in one transaction.
 */
export async function claimAgentSignupWithNewUser(
    db: Knex,
    { claimTokenHash, user }: { claimTokenHash: string; user: ClaimingUser }
): Promise<Result<ClaimedAgentSignup>> {
    try {
        const claimed = await db.transaction(async (trx) => {
            // Locked, so a concurrent claim waits here and then sees this one as claimed.
            const pending = await trx<DBAgentSignup>(TABLE).where({ claim_token_hash: claimTokenHash }).forUpdate().first();
            if (!pending) {
                throw new AgentSignupClaimError('not_found');
            }
            const state = getAgentSignupState(pending);
            if (state !== 'unclaimed') {
                throw new AgentSignupClaimError(state);
            }

            const createdUser = await userService.createUser({ ...user, account_id: pending.account_id, account_discovery_pending: false, trx });
            if (!createdUser) {
                throw new Error('failed_to_create_user');
            }

            const signup = await claimAgentSignupByHash(trx, { claimTokenHash, userId: createdUser.id });
            if (!signup) {
                throw new Error('failed_to_claim_agent_signup');
            }

            const account = await accountService.renameAfterUser(trx, { accountId: pending.account_id, name: user.name, email: user.email });
            if (!account) {
                throw new Error('failed_to_rename_account');
            }

            return { account, user: createdUser, signup };
        });
        return Ok(claimed);
    } catch (err) {
        if (err instanceof AgentSignupClaimError) {
            return Err(err);
        }
        return Err(new Error('failed_to_claim_agent_signup', { cause: err }));
    }
}

export async function getClaimedAgentSignupForAccount(db: Knex, accountId: number): Promise<DBAgentSignup | null> {
    const signup = await db<DBAgentSignup>(TABLE).where({ account_id: accountId }).whereNotNull('claimed_at').orderBy('id', 'desc').first();
    return signup ?? null;
}

export async function hasClaimedAgentSignup(db: Knex, userId: number): Promise<boolean> {
    const signup = await db<DBAgentSignup>(TABLE).select('id').where({ claimed_by_user_id: userId }).first();
    return Boolean(signup);
}

export function hashClaimToken(claimToken: string): string {
    return crypto.createHash('sha256').update(claimToken).digest('hex');
}
