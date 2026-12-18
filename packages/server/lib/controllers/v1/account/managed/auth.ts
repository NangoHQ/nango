import crypto from 'crypto';

import * as z from 'zod';

import db from '@nangohq/database';
import {
    acceptInvitation,
    accountService,
    agentSignupService,
    expirePreviousInvitations,
    getInvitation,
    userService,
    validateInvitation
} from '@nangohq/shared';
import { basePublicUrl, baseUrl, Err, flagHasUsage, nanoid, Ok, report } from '@nangohq/utils';

import { getWorkOSClient } from '../../../../clients/workos.client.js';
import { envs } from '../../../../env.js';
import { parseAnalyticsSessionId } from '../../../../middleware/productTracking.middleware.js';
import { identifyAccountMembership } from '../../../../services/accountAnalytics.service.js';
import { agentSignupClaimErrors, onAgentSignupClaimed } from '../../../../utils/agentSignupClaim.js';
import { linkNewTeamToBilling } from '../../../../utils/billing.js';
import { isDisposableEmail } from '../../../../utils/disposableEmail.js';
import { getNewUserEmailError } from '../../../../utils/newUser.js';
import { signupAcquisitionSchema } from '../../../../utils/signupAcquisition.js';
import { signupAdvertisingFromRequest } from '../../../../utils/signupAdvertising.js';
import { loginOrStartPendingMfa } from '../mfa/login.js';
import { isOAuthConsentReturnTo, safeReturnTo } from '../returnTo.js';

import type { DBInvitation, DBTeam, DBUser, Result, SignupAcquisition } from '@nangohq/types';
import type { User, WorkOS } from '@workos-inc/node';
import type { Request, Response } from 'express';

interface FinalizeManagedAuthParams {
    req: Request;
    res: Response;
    authorizedUser: User;
    organizationId?: string | undefined;
    workos: Pick<WorkOS, 'get'>;
    state?: string | undefined;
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

export interface InviteAccountState {
    agentSignupClaimNonce?: string | undefined;
    token?: string | undefined;
    returnTo?: string | undefined;
    acquisition?: SignupAcquisition | undefined;
    analyticsSessionId?: string | undefined;
}

const MAX_MANAGED_AUTH_STATE_LENGTH = 16384;

function encodeBoundedState(state: InviteAccountState): string {
    if (!Object.keys(state).length) return '';
    const encoded = Buffer.from(JSON.stringify(state)).toString('base64');
    return encoded.length <= MAX_MANAGED_AUTH_STATE_LENGTH ? encoded : '';
}

export function encodeManagedAuthState(state: InviteAccountState): string {
    const continuation: InviteAccountState = {};
    if (state.agentSignupClaimNonce) continuation.agentSignupClaimNonce = state.agentSignupClaimNonce;
    else if (state.token) continuation.token = state.token;
    else if (state.returnTo) continuation.returnTo = state.returnTo;
    if (state.analyticsSessionId) continuation.analyticsSessionId = state.analyticsSessionId;

    if (state.acquisition) {
        const withAcquisition = encodeBoundedState({ ...continuation, acquisition: state.acquisition });
        if (withAcquisition) return withAcquisition;
    }
    // Optional analytics must never displace the signup continuation.
    return encodeBoundedState(continuation);
}

export function getManagedAuthorizationUrl(provider: 'GoogleOAuth', state: InviteAccountState): string {
    return getWorkOSClient().userManagement.getAuthorizationUrl({
        clientId: envs.WORKOS_CLIENT_ID || '',
        provider,
        redirectUri: `${baseUrl}/api/v1/login/callback`,
        state: encodeManagedAuthState(state)
    });
}

export function parseManagedAuthState(state: string): InviteAccountState | null {
    try {
        if (state.length > MAX_MANAGED_AUTH_STATE_LENGTH) return null;
        const parsed = JSON.parse(Buffer.from(state, 'base64').toString('utf8')) as unknown;
        if (!parsed || typeof parsed !== 'object') return null;
        const candidate = parsed as Record<string, unknown>;
        if (candidate['token'] !== undefined && typeof candidate['token'] !== 'string') return null;
        if (candidate['returnTo'] !== undefined && typeof candidate['returnTo'] !== 'string') return null;

        const result: InviteAccountState = {};
        if (typeof candidate['agentSignupClaimNonce'] === 'string') result.agentSignupClaimNonce = candidate['agentSignupClaimNonce'];
        else if (typeof candidate['token'] === 'string') result.token = candidate['token'];
        else if (typeof candidate['returnTo'] === 'string') result.returnTo = safeReturnTo(candidate['returnTo']);
        const acquisition = signupAcquisitionSchema.parse(candidate['acquisition']);
        if (acquisition) result.acquisition = acquisition;
        const analyticsSessionId = parseAnalyticsSessionId(candidate['analyticsSessionId']);
        if (analyticsSessionId) result.analyticsSessionId = analyticsSessionId;
        return Object.keys(result).length ? result : null;
    } catch {
        return null;
    }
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

export async function setManagedAuthEmailVerification(req: Request, verification: ManagedAuthEmailVerificationData, state?: string): Promise<void> {
    req.session.managedAuthEmailVerification = {
        ...verification,
        state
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
    state: encodedState,
    responseMode = 'redirect'
}: FinalizeManagedAuthParams): Promise<void> {
    const state = parseManagedAuthState(encodedState || '');
    if (state?.analyticsSessionId) {
        res.locals['analyticsSessionId'] = state.analyticsSessionId;
    }
    let invitation: DBInvitation | null = null;
    if (state?.token) {
        const validatedInvitation = validateInvitation(await getInvitation(state.token), authorizedUser.email);
        if (validatedInvitation.isErr()) {
            res.status(400).send({ error: { code: validatedInvitation.error.code, message: validatedInvitation.error.message } });
            return;
        }
        invitation = validatedInvitation.value;
    }

    let isNewTeam = true;
    let isNewUser = false;
    let user: DBUser | null;
    if (state?.agentSignupClaimNonce) {
        user = await claimAgentSignupWithManagedUser({
            req,
            res,
            authorizedUser,
            nonce: state.agentSignupClaimNonce,
            acquisition: state.acquisition,
            responseMode
        });
        if (!user) {
            return;
        }
        isNewUser = true;
    } else {
        user = await userService.getUserByEmail(authorizedUser.email);
    }
    // Google identifies the user at this point. An OAuth consent request may only continue for an
    // existing Nango user, so stop before the normal managed-auth flow creates an account.
    if (!user && isOAuthConsentReturnTo(state?.returnTo)) {
        refuseManagedAuthentication(req, res, responseMode, { error: 'oauth_signup_not_allowed', next: state.returnTo });
        return;
    }
    if (!user) {
        isNewUser = true;
        let account: DBTeam;
        const name = managedUserName(authorizedUser);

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

                refuseManagedAuthentication(req, res, responseMode, { error: 'sso_organization_not_linked' });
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
                refuseManagedAuthentication(req, res, responseMode, { error: 'disposable_email', next: state?.returnTo });
                return;
            }

            const resAccount = await accountService.createAccount({
                name,
                email: authorizedUser.email,
                acquisition: state?.acquisition,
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

    let destination = state?.token ? '/' : (state?.returnTo ?? '/');
    try {
        if (invitation && isNewUser) {
            // New user with an invitation: created directly in the invited team, auto-accept and proceed
            await acceptInvitation(invitation.token);
        } else if (invitation) {
            // Existing user with an invitation: let them explicitly accept or decline on the invite page
            destination = `/signup/${invitation.token}`;
        } else if (user.account_discovery_pending && (!state?.returnTo || state.returnTo === '/')) {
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

async function claimAgentSignupWithManagedUser({
    req,
    res,
    authorizedUser,
    nonce,
    acquisition,
    responseMode
}: {
    req: Request;
    res: Response;
    authorizedUser: User;
    nonce: string;
    acquisition: SignupAcquisition | undefined;
    responseMode: 'json' | 'redirect';
}): Promise<DBUser | null> {
    // The claim page keeps the token, so the user can retry from there.
    const refuseClaim = (error: string) => refuseManagedAuthentication(req, res, responseMode, { path: '/claim/error', error });

    // A state from another session, forged or not, leaves this session's claim untouched.
    const pending = req.session.agentSignupClaim;
    if (!pending || !nonceMatches(pending.nonce, nonce)) {
        refuseClaim('claim_session_expired');
        return null;
    }
    delete req.session.agentSignupClaim;

    if (!envs.AUTH_ALLOW_SIGNUP) {
        refuseClaim('forbidden');
        return null;
    }

    const emailError = await getNewUserEmailError(authorizedUser.email, { rejectDisposable: true });
    if (emailError) {
        refuseClaim(emailError.error.code);
        return null;
    }

    const claimed = await agentSignupService.claimAgentSignupWithNewUser(db.knex, {
        claimTokenHash: pending.tokenHash,
        user: { email: authorizedUser.email, name: managedUserName(authorizedUser), email_verified: true, role: envs.DEFAULT_USER_ROLE }
    });
    if (claimed.isErr()) {
        if (claimed.error instanceof agentSignupService.AgentSignupClaimError) {
            refuseClaim(agentSignupClaimErrors[claimed.error.reason].error.code);
            return null;
        }
        report(claimed.error);
        res.status(500).send({ error: { code: 'error_creating_user', message: 'There was a problem creating the user. Please reach out to support.' } });
        return null;
    }

    await onAgentSignupClaimed(req, { claimed: claimed.value, method: 'google', acquisition });
    return claimed.value.user;
}

function nonceMatches(expected: string, actual: string): boolean {
    const expectedBuffer = Buffer.from(expected);
    const actualBuffer = Buffer.from(actual);
    return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

function managedUserName(authorizedUser: User): string {
    const sanitize = (s: string | null | undefined) => (s && s !== 'null' ? s : '');
    const name =
        authorizedUser.firstName || authorizedUser.lastName
            ? `${sanitize(authorizedUser.firstName)} ${sanitize(authorizedUser.lastName)}`.trim()
            : authorizedUser.email.split('@')[0];
    return name || nanoid();
}

function refuseManagedAuthentication(
    req: Request,
    res: Response,
    responseMode: 'json' | 'redirect',
    { path = '/signin', error, next }: { path?: string; error: string; next?: string | undefined }
): void {
    clearManagedAuthEmailVerification(req);
    req.audit = { ...req.audit, managedSignup: false };

    const url = new URL(path, basePublicUrl);
    url.searchParams.set('error', error);
    if (next) {
        url.searchParams.set('next', next);
    }
    respondWithSuccess(res, url.href, responseMode);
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
