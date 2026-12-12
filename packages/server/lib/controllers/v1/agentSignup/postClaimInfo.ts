import * as z from 'zod';

import db from '@nangohq/database';
import { accountService, agentSignupService } from '@nangohq/shared';
import { requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { asyncWrapper } from '../../../utils/asyncWrapper.js';

import type { PostAgentSignupClaimInfo } from '@nangohq/types';

const validation = z
    .object({
        claim_token: z.string().min(1).max(256)
    })
    .strict();

export const postAgentSignupClaimInfo = asyncWrapper<PostAgentSignupClaimInfo>(async (req, res) => {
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

    const signup = await agentSignupService.getAgentSignupByClaimToken(db.knex, val.data.claim_token);
    const accountUuid = signup ? await accountService.getUUIDFromAccountId(signup.account_id) : null;
    if (!signup || !accountUuid) {
        res.status(404).send({ error: { code: 'not_found', message: 'This claim link is invalid.' } });
        return;
    }

    res.status(200).send({
        data: {
            state: agentSignupService.getAgentSignupState(signup),
            account: { uuid: accountUuid },
            created_at: signup.created_at.toISOString(),
            expires_at: signup.expires_at.toISOString()
        }
    });
});
