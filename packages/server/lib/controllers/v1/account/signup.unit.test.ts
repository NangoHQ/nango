import crypto from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Err, globalRoles, Ok } from '@nangohq/utils';

import { envs } from '../../../env.js';
import { signup } from './signup.js';

import type * as NangoUtils from '@nangohq/utils';
import type { Request, Response } from 'express';

const {
    mockAcceptInvitation,
    mockGetInvitation,
    mockGetPlan,
    mockGetAccountById,
    mockCreateAccount,
    mockGetUserByEmail,
    mockPbkdf2,
    mockCreateUser,
    mockSendVerificationEmail,
    mockValidateInvitation,
    mockHasEnvironmentRoles
} = vi.hoisted(() => {
    return {
        mockHasEnvironmentRoles: vi.fn(),
        mockAcceptInvitation: vi.fn(),
        mockGetInvitation: vi.fn(),
        mockGetPlan: vi.fn(),
        mockGetAccountById: vi.fn(),
        mockCreateAccount: vi.fn(),
        mockGetUserByEmail: vi.fn(),
        mockPbkdf2: vi.fn(),
        mockCreateUser: vi.fn(),
        mockSendVerificationEmail: vi.fn(),
        mockValidateInvitation: vi.fn()
    };
});

vi.mock('@nangohq/database', () => ({
    default: { knex: {} }
}));

vi.mock('@nangohq/shared', () => ({
    acceptInvitation: mockAcceptInvitation,
    accountService: {
        getAccountById: mockGetAccountById,
        createAccount: mockCreateAccount
    },
    getInvitation: mockGetInvitation,
    getPlan: mockGetPlan,
    pbkdf2: mockPbkdf2,
    validateInvitation: mockValidateInvitation,
    userService: {
        getUserByEmail: mockGetUserByEmail,
        createUser: mockCreateUser
    }
}));

vi.mock('@nangohq/utils', async () => {
    const actual: typeof NangoUtils = await vi.importActual('@nangohq/utils');

    return {
        ...actual,
        flagHasPlan: false
    };
});

vi.mock('@nangohq/feature-flags', () => ({
    getFlags: () => ({ hasEnvironmentRoles: mockHasEnvironmentRoles })
}));

vi.mock('../../../helpers/email.js', () => ({
    sendVerificationEmail: mockSendVerificationEmail
}));

const nonDefaultRole = globalRoles.find((role) => role !== envs.DEFAULT_USER_ROLE);

if (!nonDefaultRole) {
    throw new Error('Expected a non-default role for signup tests');
}

function signupRequest(body: Record<string, unknown>, headers: Record<string, string> = { 'user-agent': 'vitest' }): Request {
    return {
        body,
        query: {},
        headers,
        route: { path: '/api/v1/account/signup' },
        originalUrl: '/api/v1/account/signup',
        header: vi.fn(),
        login: vi.fn((_user: unknown, callback: (err?: Error) => void) => callback())
    } as unknown as Request;
}

describe('signup', () => {
    afterEach(() => {
        envs.AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS = [];
    });

    beforeEach(() => {
        vi.clearAllMocks();
        envs.AUTH_SIGNUP_REQUIRE_USER_AGENT = false;
        mockAcceptInvitation.mockResolvedValue(undefined);
        mockPbkdf2.mockResolvedValue(Buffer.from('hashed-password'));
        mockGetAccountById.mockResolvedValue({ id: 7 });
        mockGetUserByEmail.mockResolvedValue(null);
        mockCreateUser.mockResolvedValue({ uuid: crypto.randomUUID(), id: 11, account_id: 7, role: nonDefaultRole });
        mockValidateInvitation.mockImplementation((invitation: { email: string } | null, expectedEmail: string) => {
            if (!invitation || invitation.email.toLowerCase() !== expectedEmail.toLowerCase()) {
                return Err(Object.assign(new Error('Invitation does not exist or is expired'), { code: 'not_found' }));
            }
            return Ok(invitation);
        });
    });

    it('preserves the invited role at signup when plan mode is disabled', async () => {
        const invitationToken = crypto.randomUUID();
        const email = 'invitee@example.com';

        mockGetInvitation.mockResolvedValue({
            token: invitationToken,
            email: 'Invitee@Example.com',
            account_id: 7,
            role: nonDefaultRole
        });

        const req = {
            body: { email, name: 'Invited User', password: 'Password123!', token: invitationToken },
            query: {},
            headers: { 'user-agent': 'vitest' },
            route: { path: '/api/v1/account/signup' },
            originalUrl: '/api/v1/account/signup',
            header: vi.fn(),
            login: vi.fn((_user: unknown, callback: (err?: Error) => void) => callback())
        } as unknown as Request;
        const status = vi.fn().mockReturnThis();
        const send = vi.fn().mockReturnThis();
        const res = {
            status,
            send
        } as unknown as Response;

        const next = vi.fn();

        await signup(req, res, next);

        expect(next).not.toHaveBeenCalled();
        expect(mockGetUserByEmail).toHaveBeenCalledWith(email);
        expect(mockGetInvitation).toHaveBeenCalledWith(invitationToken);
        expect(mockGetAccountById).toHaveBeenCalledWith({}, 7);
        expect(mockGetPlan).not.toHaveBeenCalled();
        expect(mockAcceptInvitation).toHaveBeenCalledWith(invitationToken);
        expect(mockPbkdf2).toHaveBeenCalled();
        expect(mockCreateUser).toHaveBeenCalledWith(
            expect.objectContaining({
                email,
                account_id: 7,
                role: nonDefaultRole
            })
        );
        expect(status).toHaveBeenCalledWith(200);
        const payload = send.mock.calls[0]?.[0] as { data: { uuid: string; verified: boolean } } | undefined;

        expect(payload?.data.verified).toBe(true);
        expect(typeof payload?.data.uuid).toBe('string');
    });

    it('refuses an invitation with environment roles while they are turned off for the team', async () => {
        const invitationToken = crypto.randomUUID();
        const email = 'invitee@example.com';
        mockGetAccountById.mockResolvedValue({ id: 7, uuid: 'account-uuid' });
        mockHasEnvironmentRoles.mockResolvedValue(false);
        mockGetInvitation.mockResolvedValue({
            token: invitationToken,
            email,
            account_id: 7,
            role: null,
            environment_roles: [{ role: 'environment_viewer', environments: 'production' }]
        });

        const req = {
            body: { email, name: 'Invited User', password: 'Password123!', token: invitationToken },
            query: {},
            headers: { 'user-agent': 'vitest' },
            header: vi.fn()
        } as unknown as Request;
        const status = vi.fn().mockReturnThis();
        const send = vi.fn().mockReturnThis();

        await signup(req, { status, send } as unknown as Response, vi.fn());

        expect(mockHasEnvironmentRoles).toHaveBeenCalledWith('account-uuid');
        expect(status).toHaveBeenCalledWith(403);
        expect(send).toHaveBeenCalledWith({ error: expect.objectContaining({ code: 'feature_disabled' }) });
        expect(mockAcceptInvitation).not.toHaveBeenCalled();
        expect(mockCreateUser).not.toHaveBeenCalled();
    });

    it('rejects an invitation used with a different email without consuming it', async () => {
        const invitationToken = crypto.randomUUID();
        const invitedEmail = 'invitee@example.com';
        const submittedEmail = 'attacker@example.com';

        mockGetInvitation.mockResolvedValue({
            token: invitationToken,
            email: invitedEmail,
            account_id: 7,
            role: nonDefaultRole
        });

        const login = vi.fn();
        const req = {
            body: { email: submittedEmail, name: 'Attacker', password: 'Password123!', token: invitationToken },
            query: {},
            headers: { 'user-agent': 'vitest' },
            route: { path: '/api/v1/account/signup' },
            originalUrl: '/api/v1/account/signup',
            header: vi.fn(),
            login
        } as unknown as Request;
        const status = vi.fn().mockReturnThis();
        const send = vi.fn().mockReturnThis();
        const res = {
            status,
            send
        } as unknown as Response;

        await signup(req, res, vi.fn());

        expect(status).toHaveBeenCalledWith(400);
        expect(send).toHaveBeenCalledWith({ error: { code: 'not_found', message: 'Invitation does not exist or is expired' } });
        expect(mockGetAccountById).not.toHaveBeenCalled();
        expect(mockAcceptInvitation).not.toHaveBeenCalled();
        expect(mockPbkdf2).not.toHaveBeenCalled();
        expect(mockCreateUser).not.toHaveBeenCalled();
        expect(login).not.toHaveBeenCalled();
    });

    it('allows enterprise admin signup with its synthetic invitation', async () => {
        const invitationToken = crypto.randomUUID();
        const email = 'admin@example.com';

        mockGetInvitation.mockResolvedValue({
            token: '',
            email: '',
            account_id: 0,
            invited_by: 0,
            accepted: true,
            role: 'administrator'
        });
        mockValidateInvitation.mockImplementation((invitation) => Ok(invitation));
        mockGetAccountById.mockResolvedValue({ id: 0 });
        const login = vi.fn((_user: unknown, callback: (err?: Error) => void) => callback());
        const req = {
            body: { email, name: 'Admin', password: 'Password123!', token: invitationToken },
            query: {},
            headers: { 'user-agent': 'vitest' },
            route: { path: '/api/v1/account/signup' },
            originalUrl: '/api/v1/account/signup',
            header: vi.fn(),
            login
        } as unknown as Request;
        const status = vi.fn().mockReturnThis();
        const send = vi.fn().mockReturnThis();
        const res = { status, send } as unknown as Response;

        await signup(req, res, vi.fn());

        expect(mockCreateUser).toHaveBeenCalledWith(expect.objectContaining({ email, account_id: 0, email_verified: true, role: 'administrator' }));
        expect(status).toHaveBeenCalledWith(200);
    });

    it('rejects a new account with a disposable email', async () => {
        const req = {
            body: { email: 'someone@1secmail.net', name: 'Someone', password: 'Password123!' },
            query: {},
            headers: { 'user-agent': 'vitest' },
            route: { path: '/api/v1/account/signup' },
            originalUrl: '/api/v1/account/signup',
            header: vi.fn()
        } as unknown as Request;
        const status = vi.fn().mockReturnThis();
        const send = vi.fn().mockReturnThis();
        const res = { status, send } as unknown as Response;

        await signup(req, res, vi.fn());

        expect(status).toHaveBeenCalledWith(400);
        const payload = send.mock.calls[0]?.[0] as { error: { code: string } } | undefined;
        expect(payload?.error.code).toBe('email_domain_not_allowed');
        expect(mockGetUserByEmail).not.toHaveBeenCalled();
        expect(mockCreateAccount).not.toHaveBeenCalled();
        expect(mockCreateUser).not.toHaveBeenCalled();
    });

    it('allows an invited user with a disposable email', async () => {
        const invitationToken = crypto.randomUUID();
        const email = 'invitee@1secmail.net';

        mockGetInvitation.mockResolvedValue({ token: invitationToken, email, account_id: 7, role: nonDefaultRole });
        const req = {
            body: { email, name: 'Invited User', password: 'Password123!', token: invitationToken },
            query: {},
            headers: { 'user-agent': 'vitest' },
            route: { path: '/api/v1/account/signup' },
            originalUrl: '/api/v1/account/signup',
            header: vi.fn(),
            login: vi.fn((_user: unknown, callback: (err?: Error) => void) => callback())
        } as unknown as Request;
        const status = vi.fn().mockReturnThis();
        const send = vi.fn().mockReturnThis();
        const res = { status, send } as unknown as Response;

        await signup(req, res, vi.fn());

        expect(mockCreateUser).toHaveBeenCalledWith(expect.objectContaining({ email, account_id: 7 }));
        expect(status).toHaveBeenCalledWith(200);
    });

    describe.each([
        { userAgent: 'no', headers: {} },
        { userAgent: 'an empty', headers: { 'user-agent': '' } },
        { userAgent: 'a blank', headers: { 'user-agent': '  ' } }
    ])('with $userAgent user agent', ({ headers }) => {
        it('signs up when AUTH_SIGNUP_REQUIRE_USER_AGENT is off', async () => {
            const token = crypto.randomUUID();
            const email = 'someone@example.com';
            mockGetInvitation.mockResolvedValue({ token, email, account_id: 7, role: nonDefaultRole });
            const status = vi.fn().mockReturnThis();
            const send = vi.fn().mockReturnThis();

            await signup(signupRequest({ email, name: 'Someone', password: 'Password123!', token }, headers), { status, send } as unknown as Response, vi.fn());

            expect(mockCreateUser).toHaveBeenCalledWith(expect.objectContaining({ email, account_id: 7 }));
            expect(status).toHaveBeenCalledWith(200);
        });

        it.each([
            { kind: 'a new team', token: undefined },
            { kind: 'an invited user', token: crypto.randomUUID() }
        ])('refuses $kind when AUTH_SIGNUP_REQUIRE_USER_AGENT is on', async ({ token }) => {
            envs.AUTH_SIGNUP_REQUIRE_USER_AGENT = true;
            const email = 'someone@example.com';
            mockGetInvitation.mockResolvedValue({ token, email, account_id: 7, role: nonDefaultRole });
            const status = vi.fn().mockReturnThis();
            const send = vi.fn().mockReturnThis();

            await signup(signupRequest({ email, name: 'Someone', password: 'Password123!', token }, headers), { status, send } as unknown as Response, vi.fn());

            expect(status).toHaveBeenCalledWith(400);
            expect(send).toHaveBeenCalledExactlyOnceWith({
                error: { code: 'error_creating_account', message: 'There was a problem creating the account. Please reach out to support.' }
            });
            expect(mockGetUserByEmail).not.toHaveBeenCalled();
            expect(mockAcceptInvitation).not.toHaveBeenCalled();
            expect(mockCreateAccount).not.toHaveBeenCalled();
            expect(mockCreateUser).not.toHaveBeenCalled();
        });
    });

    describe('with AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS', () => {
        beforeEach(() => {
            envs.AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS = ['example.com'];
        });

        it('rejects a new team from another domain before looking up the user', async () => {
            const status = vi.fn().mockReturnThis();
            const send = vi.fn().mockReturnThis();

            await signup(
                signupRequest({ email: 'someone@other.io', name: 'Someone', password: 'Password123!' }),
                { status, send } as unknown as Response,
                vi.fn()
            );

            // 400, as the signup form only shows the server's message for a 400.
            expect(status).toHaveBeenCalledWith(400);
            const payload = send.mock.calls[0]?.[0] as { error: { code: string } } | undefined;
            expect(payload?.error.code).toBe('email_domain_not_allowed');
            expect(mockGetUserByEmail).not.toHaveBeenCalled();
            expect(mockCreateAccount).not.toHaveBeenCalled();
            expect(mockCreateUser).not.toHaveBeenCalled();
        });

        it('lets a listed domain create a team, ignoring case', async () => {
            // Stop right after the domain check: a null account ends the request with a 500.
            mockCreateAccount.mockResolvedValue(null);
            const status = vi.fn().mockReturnThis();
            const send = vi.fn().mockReturnThis();

            await signup(
                signupRequest({ email: 'someone@Example.com', name: 'Someone', password: 'Password123!' }),
                { status, send } as unknown as Response,
                vi.fn()
            );

            expect(mockCreateAccount).toHaveBeenCalled();
            const payload = send.mock.calls[0]?.[0] as { error: { code: string } } | undefined;
            expect(payload?.error.code).toBe('error_creating_account');
        });

        it('still lets an invited user from another domain join', async () => {
            const invitationToken = crypto.randomUUID();
            const email = 'invitee@other.io';
            mockGetInvitation.mockResolvedValue({ token: invitationToken, email, account_id: 7, role: nonDefaultRole });
            const status = vi.fn().mockReturnThis();
            const send = vi.fn().mockReturnThis();

            await signup(
                signupRequest({ email, name: 'Invited User', password: 'Password123!', token: invitationToken }),
                { status, send } as unknown as Response,
                vi.fn()
            );

            expect(mockCreateUser).toHaveBeenCalledWith(expect.objectContaining({ email, account_id: 7 }));
            expect(status).toHaveBeenCalledWith(200);
        });
    });
});
