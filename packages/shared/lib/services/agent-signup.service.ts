import crypto from 'node:crypto';

import { Err, Ok } from '@nangohq/utils';

import accountService from './account.service.js';
import customerKeyService from './customerKey.service.js';

import type { Knex } from '@nangohq/database';
import type { DBAgentSignup, DBCustomerKey, DBEnvironment, DBTeam, Result } from '@nangohq/types';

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
    const [claimed] = await trx<DBAgentSignup>(TABLE)
        .update({ claimed_at: trx.fn.now(), claimed_by_user_id: userId, updated_at: trx.fn.now() })
        .where({ claim_token_hash: hashClaimToken(claimToken) })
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

function hashClaimToken(claimToken: string): string {
    return crypto.createHash('sha256').update(claimToken).digest('hex');
}
