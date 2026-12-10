import * as z from 'zod';

import db from '@nangohq/database';
import { acceptInvitation, accountService, getInvitation, userService, validateInvitation } from '@nangohq/shared';
import { flagHasUsage, requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { envs } from '../../../env.js';
import { sendVerificationEmail } from '../../../helpers/email.js';
import { identifyAccountMembership } from '../../../services/accountAnalytics.service.js';
import { asyncWrapper } from '../../../utils/asyncWrapper.js';
import { linkNewTeamToBilling } from '../../../utils/billing.js';
import { getNewUserEmailError } from '../../../utils/newUser.js';
import { hashPassword, passwordSchema } from '../../../utils/password.js';
import { signupAcquisitionSchema } from '../../../utils/signupAcquisition.js';
import { signupAdvertisingFromRequest } from '../../../utils/signupAdvertising.js';

import type { DBTeam, PostSignup, Role } from '@nangohq/types';

const validation = z
    .object({
        email: z.string().email(),
        password: passwordSchema,
        name: z.string(),
        token: z.string().uuid().optional(),
        foundUs: z.string().optional(),
        acquisition: signupAcquisitionSchema
    })
    .strict();

export const signup = asyncWrapper<PostSignup>(async (req, res) => {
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

    const { email, password, name, token, foundUs, acquisition }: PostSignup['Body'] = val.data;

    const emailError = await getNewUserEmailError(email, { rejectDisposable: !token && envs.AUTH_ALLOW_SIGNUP });
    if (emailError) {
        res.status(400).send(emailError);
        return;
    }

    let account: DBTeam | null;
    let invitationRole: Role = envs.DEFAULT_USER_ROLE;
    if (token) {
        // Invitation signup
        const invitation = validateInvitation(await getInvitation(token), email);
        if (invitation.isErr()) {
            res.status(400).send({ error: { code: invitation.error.code, message: invitation.error.message } });
            return;
        }

        account = await accountService.getAccountById(db.knex, invitation.value.account_id);
        if (!account) {
            res.status(500).send({ error: { code: 'server_error', message: 'Failed to get team' } });
            return;
        }

        invitationRole = invitation.value.role;
        await acceptInvitation(token);
    } else {
        if (!envs.AUTH_ALLOW_SIGNUP) {
            res.status(403).send({ error: { code: 'forbidden', message: 'Signup is disabled.' } });
            return;
        }

        // Regular account
        account = await accountService.createAccount({ name, email, foundUs, acquisition, advertising: signupAdvertisingFromRequest(req, email) });
        if (!account) {
            res.status(500).send({
                error: { code: 'error_creating_account', message: 'There was a problem creating the account. Please reach out to support.' }
            });
            return;
        }
    }

    // Create user
    const { hashedPassword, salt } = await hashPassword(password);
    const user = await userService.createUser({
        email,
        name,
        hashed_password: hashedPassword,
        salt,
        account_id: account.id,
        email_verified: token ? true : false,
        role: token ? invitationRole : envs.DEFAULT_USER_ROLE
    });
    if (!user) {
        res.status(500).send({ error: { code: 'error_creating_user', message: 'There was a problem creating the user. Please reach out to support.' } });
        return;
    }
    void identifyAccountMembership(account.id);

    if (!token && flagHasUsage) {
        await linkNewTeamToBilling(account, user);
    }

    // Ask for email validation if not coming from an invitation
    if (!token) {
        if (!user.email_verification_token) {
            res.status(400).send({ error: { code: 'email_already_verified', message: 'Email address was already verified, please login.' } });
            return;
        }

        await sendVerificationEmail(email, name, user.email_verification_token);

        // We don't login because we want to enforce email validation
        res.status(200).send({ data: { uuid: user.uuid, verified: false } });
        return;
    }

    // Login directly if we are coming from an invitation
    req.login(user, function (err) {
        if (err) {
            res.status(500).send({ error: { code: 'server_error', message: 'There was a problem logging in the user. Please reach out to support.' } });
            return;
        }

        res.status(200).send({ data: { uuid: user.uuid, verified: true } });
    });
});
