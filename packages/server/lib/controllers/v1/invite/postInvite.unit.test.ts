import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Ok, roles } from '@nangohq/utils';

import { postInvite } from './postInvite.js';

import type * as NangoUtils from '@nangohq/utils';
import type { Request, Response } from 'express';

const {
    mockTransaction,
    mockExpirePreviousInvitations,
    mockInviteEmail,
    mockGetUserByEmail,
    mockSendInviteEmail,
    mockGetEnvironmentsByAccountId,
    mockHasEnvironmentRoles
} = vi.hoisted(() => {
    return {
        mockGetEnvironmentsByAccountId: vi.fn(),
        mockHasEnvironmentRoles: vi.fn(),
        mockTransaction: vi.fn(),
        mockExpirePreviousInvitations: vi.fn(),
        mockInviteEmail: vi.fn(),
        mockGetUserByEmail: vi.fn(),
        mockSendInviteEmail: vi.fn()
    };
});

vi.mock('@nangohq/database', () => ({
    default: { knex: { transaction: mockTransaction } }
}));

vi.mock('@nangohq/shared', () => ({
    expirePreviousInvitations: mockExpirePreviousInvitations,
    inviteEmail: mockInviteEmail,
    productTracking: { track: vi.fn() },
    environmentService: { getEnvironmentsByAccountId: mockGetEnvironmentsByAccountId },
    userService: {
        getUserByEmail: mockGetUserByEmail
    }
}));

vi.mock('@nangohq/feature-flags', () => ({
    getFlags: () => ({ hasEnvironmentRoles: mockHasEnvironmentRoles })
}));

vi.mock('@nangohq/utils', async () => {
    const actual: typeof NangoUtils = await vi.importActual('@nangohq/utils');

    return {
        ...actual,
        flagHasPlan: false
    };
});

vi.mock('../../../helpers/email.js', () => ({
    sendInviteEmail: mockSendInviteEmail
}));

const nonAdminRole = roles.find((role) => role !== 'administrator');

if (!nonAdminRole) {
    throw new Error('Expected a non-administrator role for invite tests');
}

function createResponse() {
    const status = vi.fn().mockReturnThis();
    const send = vi.fn().mockReturnThis();
    const json = vi.fn().mockReturnThis();
    const res = {
        locals: {
            account: { id: 1, uuid: 'account-uuid' },
            user: { id: 2 },
            plan: null
        },
        status,
        send,
        json
    } as unknown as Response;

    return { json, res, send, status };
}

describe('postInvite', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockTransaction.mockImplementation(async (callback: (trx: object) => Promise<unknown>) => {
            return await callback({});
        });
        mockGetUserByEmail.mockResolvedValue(null);
        mockExpirePreviousInvitations.mockResolvedValue(undefined);
        mockInviteEmail.mockResolvedValue({ token: 'invite-token' });
        mockSendInviteEmail.mockResolvedValue(undefined);
        mockHasEnvironmentRoles.mockResolvedValue(false);
        mockGetEnvironmentsByAccountId.mockResolvedValue(Ok([{ id: 10 }, { id: 11 }]));
    });

    function inviteRequest(body: Record<string, unknown>) {
        return {
            body: { emails: ['invitee@example.com'], ...body },
            query: { env: 'dev' },
            route: { path: '/api/v1/invite' },
            originalUrl: '/api/v1/invite',
            header: vi.fn()
        } as unknown as Request;
    }

    it('rejects an environment role while environment roles are off for the account', async () => {
        const { res, send, status } = createResponse();

        await postInvite(inviteRequest({ role: 'environment_admin', environment_ids: [10] }), res, vi.fn());

        expect(status).toHaveBeenCalledWith(403);
        expect(send).toHaveBeenCalledWith({ error: expect.objectContaining({ code: 'feature_disabled' }) });
        expect(mockInviteEmail).not.toHaveBeenCalled();
    });

    it('stores the environments of an environment role invite', async () => {
        mockHasEnvironmentRoles.mockResolvedValue(true);
        const { res, status } = createResponse();

        await postInvite(inviteRequest({ role: 'environment_viewer', environment_ids: [11, 10, 11] }), res, vi.fn());

        expect(mockInviteEmail).toHaveBeenCalledWith(expect.objectContaining({ role: 'environment_viewer', environmentIds: [10, 11] }));
        expect(status).toHaveBeenCalledWith(200);
    });

    it('rejects an environment role invite without environments', async () => {
        mockHasEnvironmentRoles.mockResolvedValue(true);
        const { res, send, status } = createResponse();

        await postInvite(inviteRequest({ role: 'environment_reader' }), res, vi.fn());

        expect(status).toHaveBeenCalledWith(400);
        expect(send).toHaveBeenCalledWith({ error: expect.objectContaining({ code: 'environment_ids_required' }) });
        expect(mockInviteEmail).not.toHaveBeenCalled();
    });

    it('rejects environments on a role that cannot hold them', async () => {
        const { res, send, status } = createResponse();

        await postInvite(inviteRequest({ role: 'administrator', environment_ids: [10] }), res, vi.fn());

        expect(status).toHaveBeenCalledWith(400);
        expect(send).toHaveBeenCalledWith({ error: expect.objectContaining({ code: 'environment_ids_not_allowed' }) });
    });

    it('allows non-administrator invite roles when plan mode is disabled', async () => {
        const req = {
            body: { emails: ['invitee@example.com'], role: nonAdminRole },
            query: { env: 'dev' },
            route: { path: '/api/v1/invite' },
            originalUrl: '/api/v1/invite',
            header: vi.fn()
        } as unknown as Request;
        const { res, send, status } = createResponse();

        await postInvite(req, res, vi.fn());

        expect(mockInviteEmail).toHaveBeenCalledWith(
            expect.objectContaining({
                email: 'invitee@example.com',
                role: nonAdminRole
            })
        );
        expect(status).toHaveBeenCalledWith(200);
        expect(send).toHaveBeenCalledWith({ data: { invited: ['invitee@example.com'] } });
    });

    it('sends isExistingUser=false for new users', async () => {
        mockGetUserByEmail.mockResolvedValue(null);

        const req = {
            body: { emails: ['newuser@example.com'] },
            query: { env: 'dev' },
            route: { path: '/api/v1/invite' },
            originalUrl: '/api/v1/invite',
            header: vi.fn()
        } as unknown as Request;
        const { res } = createResponse();

        await postInvite(req, res, vi.fn());

        expect(mockSendInviteEmail).toHaveBeenCalledWith(expect.objectContaining({ email: 'newuser@example.com', isExistingUser: false }));
    });

    it('sends isExistingUser=true when invitee already has an account on a different team', async () => {
        mockGetUserByEmail.mockResolvedValue({ id: 99, account_id: 999 });

        const req = {
            body: { emails: ['existing@example.com'] },
            query: { env: 'dev' },
            route: { path: '/api/v1/invite' },
            originalUrl: '/api/v1/invite',
            header: vi.fn()
        } as unknown as Request;
        const { res } = createResponse();

        await postInvite(req, res, vi.fn());

        expect(mockSendInviteEmail).toHaveBeenCalledWith(expect.objectContaining({ email: 'existing@example.com', isExistingUser: true }));
    });

    it('skips invite when invitee is already a member of the same team', async () => {
        mockGetUserByEmail.mockResolvedValue({ id: 99, account_id: 1 }); // same account_id as res.locals.account.id

        const req = {
            body: { emails: ['member@example.com'] },
            query: { env: 'dev' },
            route: { path: '/api/v1/invite' },
            originalUrl: '/api/v1/invite',
            header: vi.fn()
        } as unknown as Request;
        const { res, send, status } = createResponse();

        await postInvite(req, res, vi.fn());

        expect(mockSendInviteEmail).not.toHaveBeenCalled();
        expect(status).toHaveBeenCalledWith(200);
        expect(send).toHaveBeenCalledWith({ data: { invited: [] } });
    });
});
