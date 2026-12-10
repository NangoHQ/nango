import * as z from 'zod';

import db from '@nangohq/database';
import { agentSignupService, userService } from '@nangohq/shared';
import { getLogger, requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { userToAPI } from '../../../formatters/user.js';
import { asyncWrapper } from '../../../utils/asyncWrapper.js';

import type { ConfirmEmail } from '@nangohq/types';

const logger = getLogger('Server.ConfirmEmail');

const validation = z
    .object({
        token: z.uuidv4()
    })
    .strict();

export const confirmEmail = asyncWrapper<ConfirmEmail>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req);
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const val = validation.safeParse(req.body);

    if (!val.success) {
        res.status(400).send({
            error: { code: 'invalid_body', errors: zodErrorToHTTP(val.error) }
        });
        return;
    }

    const { token } = val.data;

    const tokenResponse = await userService.getUserByToken(token);

    if (tokenResponse.isErr()) {
        const error = tokenResponse.error;

        if (error.message === 'token_expired') {
            res.status(400).send({
                error: {
                    code: 'token_expired',
                    message: 'The token has expired.'
                }
            });
        } else if (error.message === 'user_not_found') {
            res.status(400).send({
                error: {
                    code: 'invalid_token',
                    message: 'The token is invalid.'
                }
            });
        } else {
            logger.error('Error validating user', error);
            res.status(500).send({
                error: { code: 'error_validating_user', message: 'There was a problem validating the user. Please reach out to support.' }
            });
        }

        return;
    }

    const user = tokenResponse.value;
    // A user who claimed an agent's account already has the account they came for.
    const claimedAgentSignup = await agentSignupService.hasClaimedAgentSignup(db.knex, user.id);
    await userService.verifyUserEmail(user.id, { markAccountDiscoveryPending: !claimedAgentSignup });

    res.status(200).send({ user: userToAPI(user) });
});
