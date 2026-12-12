import crypto from 'crypto';

import * as z from 'zod';

import { agentSignupService } from '@nangohq/shared';
import { requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { analyticsSessionIdFromRequest } from '../../../middleware/productTracking.middleware.js';
import { asyncWrapper } from '../../../utils/asyncWrapper.js';
import { signupAcquisitionSchema } from '../../../utils/signupAcquisition.js';
import { getManagedAuthorizationUrl, saveSession } from '../account/managed/auth.js';

import type { PostAgentSignupClaimGoogle } from '@nangohq/types';

const validation = z
    .object({
        claim_token: z.string().min(1).max(256),
        acquisition: signupAcquisitionSchema
    })
    .strict();

export const postAgentSignupClaimGoogle = asyncWrapper<PostAgentSignupClaimGoogle>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req);
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const val = validation.safeParse(req.body);
    if (!val.success) {
        res.status(400).send({ error: { code: 'invalid_body', errors: zodErrorToHTTP(val.error) } });
        return;
    }

    const { claim_token: claimToken, acquisition }: PostAgentSignupClaimGoogle['Body'] = val.data;

    // In the session, not the Google state, because the state travels in URLs that end up in traces.
    // Only the hash, so the sessions table never holds a usable token.
    const nonce = crypto.randomBytes(16).toString('hex');
    req.session.agentSignupClaim = { tokenHash: agentSignupService.hashClaimToken(claimToken), nonce };
    await saveSession(req);

    const url = getManagedAuthorizationUrl('GoogleOAuth', {
        agentSignupClaimNonce: nonce,
        acquisition,
        analyticsSessionId: analyticsSessionIdFromRequest(req)
    });
    res.send({ data: { url } });
});
