import * as z from 'zod';

import db from '@nangohq/database';
import { agentSignupService } from '@nangohq/shared';
import { report, requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { envs } from '../../../env.js';
import { sendVerificationEmail } from '../../../helpers/email.js';
import { agentSignupClaimErrors, onAgentSignupClaimed } from '../../../utils/agentSignupClaim.js';
import { asyncWrapper } from '../../../utils/asyncWrapper.js';
import { getNewUserEmailError } from '../../../utils/newUser.js';
import { hashPassword, passwordSchema } from '../../../utils/password.js';
import { signupAcquisitionSchema } from '../../../utils/signupAcquisition.js';

import type { PostAgentSignupClaim } from '@nangohq/types';

const validation = z
    .object({
        claim_token: z.string().min(1).max(256),
        email: z.string().email(),
        name: z.string(),
        password: passwordSchema,
        acquisition: signupAcquisitionSchema
    })
    .strict();

export const postAgentSignupClaim = asyncWrapper<PostAgentSignupClaim>(async (req, res) => {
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

    const { claim_token: claimToken, email, name, password, acquisition }: PostAgentSignupClaim['Body'] = val.data;

    if (!envs.AUTH_ALLOW_SIGNUP) {
        res.status(403).send({ error: { code: 'forbidden', message: 'Signup is disabled.' } });
        return;
    }

    const emailError = await getNewUserEmailError(email, { rejectDisposable: true });
    if (emailError) {
        res.status(400).send(emailError);
        return;
    }

    const { hashedPassword, salt } = await hashPassword(password);
    const claimed = await agentSignupService.claimAgentSignupWithNewUser(db.knex, {
        claimTokenHash: agentSignupService.hashClaimToken(claimToken),
        user: { email, name, hashed_password: hashedPassword, salt, email_verified: false, role: envs.DEFAULT_USER_ROLE }
    });
    if (claimed.isErr()) {
        if (claimed.error instanceof agentSignupService.AgentSignupClaimError) {
            res.status(400).send(agentSignupClaimErrors[claimed.error.reason]);
            return;
        }
        report(claimed.error);
        res.status(500).send({ error: { code: 'error_creating_user', message: 'There was a problem creating the user. Please reach out to support.' } });
        return;
    }

    await onAgentSignupClaimed(req, { claimed: claimed.value, method: 'password', acquisition });

    const { user } = claimed.value;
    if (user.email_verification_token) {
        try {
            await sendVerificationEmail(email, name, user.email_verification_token);
        } catch (err) {
            // The claim is committed, so the user can resend the email instead of retrying a claim that would now be refused.
            report(err);
        }
    }

    // Like signup, no session until the user verifies their email.
    res.status(200).send({ data: { uuid: user.uuid, verified: false } });
});
