import crypto from 'crypto';

import * as z from 'zod';

import db from '@nangohq/database';
import { acceptInvitation, accountService, getInvitation, pbkdf2, userService, validateInvitation } from '@nangohq/shared';
import { flagHasUsage, PBKDF2_ITERATIONS, requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { envs } from '../../../env.js';
import { requireUserRole } from '../../../formatters/user.js';
import { sendVerificationEmail } from '../../../helpers/email.js';
import { identifyAccountMembership } from '../../../services/accountAnalytics.service.js';
import { asyncWrapper } from '../../../utils/asyncWrapper.js';
import { linkNewTeamToBilling } from '../../../utils/billing.js';
import { isDisposableEmail } from '../../../utils/disposableEmail.js';
import { environmentRolesDisabledError, invitedRoleAllowed } from '../../../utils/rbac.js';
import { signupAcquisitionSchema } from '../../../utils/signupAcquisition.js';
import { signupAdvertisingFromRequest } from '../../../utils/signupAdvertising.js';
import { isSignupDomainAllowed } from '../../../utils/signupDomain.js';

import type { DBTeam, PostSignup, UserRole } from '@nangohq/types';

export const signupDomainNotAllowedMessage = 'Signup is not open to this email domain. Ask a team administrator to invite you.';

export const passwordSchema = z
    .string()
    .min(12)
    .max(64)
    .refine((value) => {
        return value.match(/[A-Z]+/) && value.match(/[0-9]/) && value.match(/[^a-zA-Z0-9]/);
    }, 'Password should be least 12 characters with uppercase, a number and a special character');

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

    // Before the user lookup, so an unverified disposable signup can't get a fresh verification email.
    if (!token && envs.AUTH_ALLOW_SIGNUP && isDisposableEmail(email)) {
        res.status(400).send({ error: { code: 'disposable_email', message: 'Please sign up with a permanent email address.' } });
        return;
    }

    // Also before the user lookup, so it can't be used to check whether an outside address has an account.
    if (!token && envs.AUTH_ALLOW_SIGNUP && !isSignupDomainAllowed(email)) {
        res.status(400).send({ error: { code: 'signup_domain_not_allowed', message: signupDomainNotAllowedMessage } });
        return;
    }

    const existingUser = await userService.getUserByEmail(email);
    if (existingUser) {
        if (!existingUser.email_verified) {
            res.status(400).send({
                error: {
                    code: 'email_not_verified',
                    message: 'A user already exists with this email address but the address is not verified.'
                }
            });
        } else {
            res.status(400).send({
                error: {
                    code: 'user_already_exists',
                    message: 'User with this email already exists'
                }
            });
        }
        return;
    }

    let account: DBTeam | null;
    let invitationRole: UserRole = envs.DEFAULT_USER_ROLE;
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

        invitationRole = requireUserRole(invitation.value);
        if (!(await invitedRoleAllowed(invitationRole, account))) {
            res.status(403).send({ error: environmentRolesDisabledError });
            return;
        }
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
    const salt = crypto.randomBytes(16).toString('base64');
    const hashedPassword = (await pbkdf2(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')).toString('base64');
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
