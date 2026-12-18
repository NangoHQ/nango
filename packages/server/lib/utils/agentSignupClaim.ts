import { accountService, productTracking } from '@nangohq/shared';
import { flagHasUsage } from '@nangohq/utils';

import { identifyAccountMembership } from '../services/accountAnalytics.service.js';
import { linkNewTeamToBilling } from './billing.js';
import { signupAdvertisingFromRequest } from './signupAdvertising.js';

import type { agentSignupService } from '@nangohq/shared';
import type { SignupAcquisition } from '@nangohq/types';
import type { Request } from 'express';

type ClaimRefusal = agentSignupService.AgentSignupClaimError['reason'];

export const agentSignupClaimErrors = {
    not_found: { error: { code: 'invalid_claim_token', message: 'This claim link is invalid.' } },
    expired: { error: { code: 'claim_expired', message: 'This claim link has expired. Sign up to create a new account.' } },
    claimed: { error: { code: 'already_claimed', message: 'This account was already claimed.' } }
} as const satisfies Record<ClaimRefusal, { error: { code: string; message: string } }>;

/**
 * Side effects of a claim, run after its transaction commits. The account counts as created at claim, not when the agent created it.
 */
export async function onAgentSignupClaimed(
    req: Pick<Request, 'cookies' | 'headers'>,
    {
        claimed,
        method,
        acquisition
    }: { claimed: agentSignupService.ClaimedAgentSignup; method: 'password' | 'google'; acquisition?: SignupAcquisition | undefined }
): Promise<void> {
    const { account, user, signup } = claimed;

    void identifyAccountMembership(account.id);
    accountService.trackAccountCreated(account, { acquisition, advertising: signupAdvertisingFromRequest(req, user.email) });
    productTracking.track({
        name: 'auth:agent_signup_claim',
        team: account,
        user,
        eventProperties: { method, ...(signup.agent_name ? { agent_name: signup.agent_name } : {}) }
    });

    if (flagHasUsage) {
        await linkNewTeamToBilling(account, user);
    }
}
