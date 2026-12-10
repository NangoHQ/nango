import { randomBytes, timingSafeEqual } from 'node:crypto';

import * as z from 'zod';

import db from '@nangohq/database';
import { acceptInvitation, accountService, expirePreviousInvitations, getInvitation, userService, validateInvitation } from '@nangohq/shared';
import { basePublicUrl, baseUrl, Err, flagHasUsage, nanoid, Ok, report } from '@nangohq/utils';

import { envs } from '../../../../env.js';
import { identifyAccountMembership } from '../../../../services/accountAnalytics.service.js';
import { linkNewTeamToBilling } from '../../../../utils/billing.js';
import { isDisposableEmail } from '../../../../utils/disposableEmail.js';
import { signupAdvertisingFromRequest } from '../../../../utils/signupAdvertising.js';
import { loginOrStartPendingMfa } from '../mfa/login.js';
import { isOAuthConsentReturnTo, safeReturnTo } from '../returnTo.js';

import type { DBInvitation, DBTeam, Result, SignupAcquisition } from '@nangohq/types';
import type { User, WorkOS } from '@workos-inc/node';
import type { Request, Response } from 'express';

interface FinalizeManagedAuthParams {
    req: Request;
    res: Response;
    authorizedUser: User;
    organizationId?: string | undefined;
    workos: Pick<WorkOS, 'get'>;
    continuation: ManagedAuthContinuation;
    responseMode?: 'json' | 'redirect';
}

export interface ManagedAuthEmailVerificationData {
    email: string;
    emailVerificationId: string;
    pendingAuthenticationToken: string;
}

interface ManagedAuthVerificationRequiredError {
    rawData?: {
        code?: string;
        pending_authentication_token?: string;
        email?: string;
        email_verification_id?: string;
    };
}

export interface ManagedAuthContinuation {
    token?: string | undefined;
    returnTo?: string | undefined;
    acquisition?: SignupAcquisition | undefined;
    analyticsSessionId?: string | undefined;
}

export const managedAuthCallbackUrl = `${baseUrl}/api/v1/login/callback`;

const MANAGED_AUTH_LOGIN_TTL_MS = 10 * 60 * 1000;

export function buildManagedAuthContinuation(input: ManagedAuthContinuation): ManagedAuthContinuation {
    const continuation: ManagedAuthContinuation = {};
    if (input.token) continuation.token = input.token;
    else if (input.returnTo) continuation.returnTo = safeReturnTo(input.returnTo);
    if (input.acquisition) continuation.acquisition = input.acquisition;
    if (input.analyticsSessionId) continuation.analyticsSessionId = input.analyticsSessionId;
    return continuation;
}

// The nonce is the OAuth `state`: without it any page could finish a login in the victim's browser.
export async function startManagedAuthLogin(req: Request, continuation: ManagedAuthContinuation): Promise<string> {
    const nonce = randomBytes(32).toString('base64url');
    req.session.managedAuthLogin = { nonce, createdAt: Date.now(), continuation };
    await saveSession(req);
    return nonce;
}

export function consumeManagedAuthLogin(req: Request, state: string): ManagedAuthContinuation | null {
    const login = req.session.managedAuthLogin;
    if (!login) {
        return null;
    }
    if (Date.now() - login.createdAt > MANAGED_AUTH_LOGIN_TTL_MS) {
        delete req.session.managedAuthLogin;
        return null;
    }

    const expected = Buffer.from(login.nonce);
    const received = Buffer.from(state);
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
        return null;
    }
    delete req.session.managedAuthLogin;
    return login.continuation;
}

export function clearManagedAuthEmailVerification(req: Request) {
    delete req.session.managedAuthEmailVerification;
}

export function getManagedAuthEmailVerificationFromError(err: unknown): ManagedAuthEmailVerificationData | null {
    const workosErr = err as ManagedAuthVerificationRequiredError;

    if (
        workosErr.rawData?.code !== 'email_verification_required' ||
        !workosErr.rawData.pending_authentication_token ||
        !workosErr.rawData.email ||
        !workosErr.rawData.email_verification_id
    ) {
        return null;
    }

    return {
        email: workosErr.rawData.email,
        pendingAuthenticationToken: workosErr.rawData.pending_authentication_token,
        emailVerificationId: workosErr.rawData.email_verification_id
    };
}

export async function saveSession(req: Request): Promise<void> {
    await new Promise<void>((resolve, reject) => {
        req.session.save((err) => {
            if (err) {
                reject(err instanceof Error ? err : new Error(String(err)));
                return;
            }

            resolve();
        });
    });
}

export async function setManagedAuthEmailVerification(
    req: Request,
    verification: ManagedAuthEmailVerificationData,
    continuation: ManagedAuthContinuation
): Promise<void> {
    req.session.managedAuthEmailVerification = {
        ...verification,
        continuation
    };
    await saveSession(req);
}

export function getManagedAuthRequestMetadata(req: Request) {
    const userAgentHeader = req.headers['user-agent'];
    const userAgent = Array.isArray(userAgentHeader) ? userAgentHeader[0] : userAgentHeader || undefined;
    const ipAddress = req.ip || undefined;

    const metadata: { ipAddress?: string; userAgent?: string } = {};
    if (ipAddress) {
        metadata.ipAddress = ipAddress;
    }
    if (userAgent) {
        metadata.userAgent = userAgent;
    }

    return metadata;
}

export async function finalizeManagedAuthentication({
    req,
    res,
    authorizedUser,
    organizationId,
    workos,
    continuation: state,
    responseMode = 'redirect'
}: FinalizeManagedAuthParams): Promise<void> {
    if (state.analyticsSessionId) {
        res.locals['analyticsSessionId'] = state.analyticsSessionId;
    }
    let invitation: DBInvitation | null = null;
    if (state.token) {
        const validatedInvitation = validateInvitation(await getInvitation(state.token), authorizedUser.email);
        if (validatedInvitation.isErr()) {
            res.status(400).send({ error: { code: validatedInvitation.error.code, message: validatedInvitation.error.message } });
            return;
        }
        invitation = validatedInvitation.value;
    }

    let isNewTeam = true;
    let isNewUser = false;
    let user = await userService.getUserByEmail(authorizedUser.email);
    // Google identifies the user at this point. An OAuth consent request may only continue for an
    // existing Nango user, so stop before the normal managed-auth flow creates an account.
    if (!user && isOAuthConsentReturnTo(state.returnTo)) {
        clearManagedAuthEmailVerification(req);
        req.audit = { ...req.audit, managedSignup: false };

        const signinUrl = new URL('/signin', basePublicUrl);
        signinUrl.searchParams.set('error', 'oauth_signup_not_allowed');
        signinUrl.searchParams.set('next', state.returnTo);
        respondWithSuccess(res, signinUrl.href, responseMode);
        return;
    }
    if (!user) {
        isNewUser = true;
        let account: DBTeam;
        const sanitize = (s: string | null | undefined) => (s && s !== 'null' ? s : '');
        let name =
            authorizedUser.firstName || authorizedUser.lastName
                ? `${sanitize(authorizedUser.firstName)} ${sanitize(authorizedUser.lastName)}`.trim()
                : authorizedUser.email.split('@')[0];
        if (!name) {
            name = nanoid();
        }

        if (invitation) {
            // Invitation takes priority over org membership — user joins the invited team
            isNewTeam = false;
            account = (await accountService.getAccountById(db.knex, invitation.account_id))!;
        } else if (organizationId) {
            // The organization's WorkOS external ID, set by Nango in the WorkOS dashboard to the account UUID,
            // decides which account SSO users join.
            const linkedAccount = await getAccountLinkedToOrganization(workos, organizationId);
            if (linkedAccount.isErr()) {
                report(linkedAccount.error, { organizationId });
                if (linkedAccount.error.reason === 'workos_request_failed') {
                    res.status(500).send({ error: { code: 'server_error', message: 'Failed to load SSO organization' } });
                    return;
                }

                clearManagedAuthEmailVerification(req);
                req.audit = { ...req.audit, managedSignup: false };

                const signinUrl = new URL('/signin', basePublicUrl);
                signinUrl.searchParams.set('error', 'sso_organization_not_linked');
                respondWithSuccess(res, signinUrl.href, responseMode);
                return;
            }

            account = linkedAccount.value;
            isNewTeam = false;
            await expirePreviousInvitations({ accountId: account.id, email: authorizedUser.email, trx: db.knex });
        } else {
            if (!envs.AUTH_ALLOW_SIGNUP) {
                res.status(403).send({ error: { code: 'forbidden', message: 'Signup is disabled.' } });
                return;
            }

            if (isDisposableEmail(authorizedUser.email)) {
                clearManagedAuthEmailVerification(req);
                req.audit = { ...req.audit, managedSignup: false };

                const signinUrl = new URL('/signin', basePublicUrl);
                signinUrl.searchParams.set('error', 'disposable_email');
                if (state.returnTo) {
                    signinUrl.searchParams.set('next', state.returnTo);
                }
                respondWithSuccess(res, signinUrl.href, responseMode);
                return;
            }

            const resAccount = await accountService.createAccount({
                name,
                email: authorizedUser.email,
                acquisition: state.acquisition,
                advertising: signupAdvertisingFromRequest(req, authorizedUser.email)
            });
            if (!resAccount) {
                res.status(500).send({ error: { code: 'error_creating_account', message: 'Failed to create account' } });
                return;
            }
            account = resAccount;
        }

        // Invited users do not go through account discovery:
        const account_discovery_pending = !invitation;

        user = await userService.createUser({
            email: authorizedUser.email,
            name,
            account_id: account.id,
            email_verified: true,
            account_discovery_pending,
            role: invitation ? invitation.role : envs.DEFAULT_USER_ROLE
        });
        if (!user) {
            res.status(500).send({ error: { code: 'error_creating_user', message: 'There was a problem creating the user. Please reach out to support.' } });
            return;
        }
        void identifyAccountMembership(account.id);

        if (isNewTeam && flagHasUsage) {
            await linkNewTeamToBilling(account, user);
        }
    }

    clearManagedAuthEmailVerification(req);

    let destination = state.token ? '/' : (state.returnTo ?? '/');
    try {
        if (invitation && isNewUser) {
            // New user with an invitation: created directly in the invited team, auto-accept and proceed
            await acceptInvitation(invitation.token);
        } else if (invitation) {
            // Existing user with an invitation: let them explicitly accept or decline on the invite page
            destination = `/signup/${invitation.token}`;
        } else if (user.account_discovery_pending && (!state.returnTo || state.returnTo === '/')) {
            // Only reaching onboarding clears the flag, so a destination defers this to the next sign-in.
            destination = '/onboarding/account-discovery';
        }
    } catch (err) {
        report(err);
        res.status(500).send({ error: { code: 'server_error', message: 'Failed to finalize login' } });
        return;
    }

    try {
        const pendingMfa = await loginOrStartPendingMfa(req, user, destination);
        if (pendingMfa) {
            respondWithSuccess(res, `${basePublicUrl}/signin/mfa`, responseMode);
            return;
        }
    } catch (err) {
        report(err);
        res.status(500).send({ error: { code: 'server_error', message: 'Failed to login' } });
        return;
    }

    req.audit = { ...req.audit, managedSignup: isNewUser };

    respondWithSuccess(res, `${basePublicUrl}${destination}`, responseMode);
}

const workosOrganizationSchema = z.object({ external_id: z.string().uuid().nullish() });

type OrganizationLinkFailure = 'workos_request_failed' | 'invalid_organization_payload' | 'external_id_missing' | 'account_not_found';

class OrganizationLinkError extends Error {
    constructor(
        public readonly reason: OrganizationLinkFailure,
        options?: { cause?: unknown }
    ) {
        super(`sso_organization_not_linked: ${reason}`, options);
        this.name = 'OrganizationLinkError';
    }
}

/**
 * WorkOS SDK 6.x drops `external_id` from organizations, so read the raw API response.
 */
async function getAccountLinkedToOrganization(workos: Pick<WorkOS, 'get'>, organizationId: string): Promise<Result<DBTeam, OrganizationLinkError>> {
    let data: unknown;
    try {
        ({ data } = await workos.get<unknown>(`/organizations/${encodeURIComponent(organizationId)}`));
    } catch (err) {
        return Err(new OrganizationLinkError('workos_request_failed', { cause: err }));
    }

    const parsed = workosOrganizationSchema.safeParse(data);
    if (!parsed.success) {
        return Err(new OrganizationLinkError('invalid_organization_payload', { cause: parsed.error }));
    }
    if (!parsed.data.external_id) {
        return Err(new OrganizationLinkError('external_id_missing'));
    }

    const account = await accountService.getAccountByUUID(parsed.data.external_id);
    if (!account) {
        return Err(new OrganizationLinkError('account_not_found'));
    }
    return Ok(account);
}

function respondWithSuccess(res: Response, url: string, responseMode: 'json' | 'redirect') {
    if (responseMode === 'json') {
        res.send({ data: { url } });
        return;
    }

    res.redirect(url);
}
