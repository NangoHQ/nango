import crypto from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { globalRoles, Ok } from '@nangohq/utils';

import { envs } from '../../../env.js';
import { acceptInvite } from './acceptInvite.js';

import type * as NangoUtils from '@nangohq/utils';
import type { Request, Response } from 'express';

const { mockAcceptInvitation, mockEnvironmentRolesEnabled, mockGetAccountById, mockGetInvitation, mockGetPlan, mockUpdateUser, mockValidateInvitation } =
    vi.hoisted(() => {
        return {
            mockAcceptInvitation: vi.fn(),
            mockEnvironmentRolesEnabled: vi.fn(),
            mockGetAccountById: vi.fn(),
            mockGetInvitation: vi.fn(),
            mockGetPlan: vi.fn(),
            mockUpdateUser: vi.fn(),
            mockValidateInvitation: vi.fn()
        };
    });

vi.mock('@nangohq/database', () => ({
    default: { knex: {} }
}));

vi.mock('@nangohq/shared', () => ({
    acceptInvitation: mockAcceptInvitation,
    accountService: { getAccountById: mockGetAccountById },
    getInvitation: mockGetInvitation,
    getPlan: mockGetPlan,
    validateInvitation: mockValidateInvitation,
    userService: {
        update: mockUpdateUser
    }
}));

vi.mock('@nangohq/feature-flags', () => ({
    getFlags: () => ({ hasEnvironmentRoles: mockEnvironmentRolesEnabled })
}));

vi.mock('@nangohq/utils', async () => {
    const actual: typeof NangoUtils = await vi.importActual('@nangohq/utils');

    return {
        ...actual,
        flagHasPlan: false
    };
});

const nonDefaultRole = globalRoles.find((role) => role !== envs.DEFAULT_USER_ROLE);

if (!nonDefaultRole) {
    throw new Error('Expected a non-default role for invite acceptance tests');
}

describe('acceptInvite', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockAcceptInvitation.mockResolvedValue(undefined);
        mockUpdateUser.mockResolvedValue({ id: 2, account_id: 3, role: nonDefaultRole });
        mockValidateInvitation.mockImplementation((invitation) => Ok(invitation));
        mockGetAccountById.mockResolvedValue({ id: 3, uuid: 'account-uuid' });
        mockEnvironmentRolesEnabled.mockResolvedValue(true);
    });

    it('preserves the invited role when plan mode is disabled', async () => {
        const invitationId = crypto.randomUUID();
        mockGetInvitation.mockResolvedValue({
            token: invitationId,
            email: 'invitee@example.com',
            account_id: 3,
            role: nonDefaultRole
        });

        const req = {
            params: { id: invitationId },
            query: {},
            route: { path: '/api/v1/invite/:id' },
            originalUrl: '/api/v1/invite/:id',
            header: vi.fn(),
            session: {
                passport: {},
                save: vi.fn((callback: (err?: Error) => void) => callback())
            }
        } as unknown as Request;
        const status = vi.fn().mockReturnThis();
        const send = vi.fn().mockReturnThis();
        const res = {
            locals: {
                user: { id: 2, email: 'invitee@example.com' }
            },
            status,
            send
        } as unknown as Response;

        await acceptInvite(req, res, vi.fn());

        expect(mockGetPlan).not.toHaveBeenCalled();
        expect(mockUpdateUser).toHaveBeenCalledWith({ id: 2, account_id: 3, role: nonDefaultRole });
        expect(status).toHaveBeenCalledWith(200);
        expect(send).toHaveBeenCalledWith({ data: { success: true } });
    });

    it('gives the member the environments the invitation was limited to', async () => {
        const invitationId = crypto.randomUUID();
        mockGetInvitation.mockResolvedValue({
            token: invitationId,
            email: 'invitee@example.com',
            account_id: 3,
            role: null,
            environment_roles: [{ role: 'environment_viewer', environments: [9, 11] }]
        });

        const req = {
            params: { id: invitationId },
            query: {},
            route: { path: '/api/v1/invite/:id' },
            originalUrl: '/api/v1/invite/:id',
            header: vi.fn(),
            session: {
                passport: {},
                save: vi.fn((callback: (err?: Error) => void) => callback())
            }
        } as unknown as Request;
        const res = {
            locals: { user: { id: 2, email: 'invitee@example.com' } },
            status: vi.fn().mockReturnThis(),
            send: vi.fn().mockReturnThis()
        } as unknown as Response;

        await acceptInvite(req, res, vi.fn());

        expect(mockUpdateUser).toHaveBeenCalledWith({ id: 2, account_id: 3, role: [{ role: 'environment_viewer', environments: [9, 11] }] });
    });

    it('refuses an environment role invitation when environment roles are off for the team', async () => {
        const invitationId = crypto.randomUUID();
        mockGetInvitation.mockResolvedValue({
            token: invitationId,
            email: 'invitee@example.com',
            account_id: 3,
            role: null,
            environment_roles: [{ role: 'environment_viewer', environments: [9] }]
        });
        mockEnvironmentRolesEnabled.mockResolvedValue(false);

        const req = {
            params: { id: invitationId },
            query: {},
            route: { path: '/api/v1/invite/:id' },
            originalUrl: '/api/v1/invite/:id',
            header: vi.fn(),
            session: { passport: {}, save: vi.fn() }
        } as unknown as Request;
        const status = vi.fn().mockReturnThis();
        const send = vi.fn().mockReturnThis();
        const res = { locals: { user: { id: 2, email: 'invitee@example.com' } }, status, send } as unknown as Response;

        await acceptInvite(req, res, vi.fn());

        expect(mockEnvironmentRolesEnabled).toHaveBeenCalledWith('account-uuid');
        expect(status).toHaveBeenCalledWith(403);
        expect(send).toHaveBeenCalledWith({ error: { code: 'feature_disabled', message: 'Environment roles are not available for this team' } });
        expect(mockAcceptInvitation).not.toHaveBeenCalled();
        expect(mockUpdateUser).not.toHaveBeenCalled();
    });

    it('does not check the environment roles flag for an account-wide role', async () => {
        const invitationId = crypto.randomUUID();
        mockGetInvitation.mockResolvedValue({
            token: invitationId,
            email: 'invitee@example.com',
            account_id: 3,
            role: nonDefaultRole,
            environment_roles: null
        });
        mockEnvironmentRolesEnabled.mockResolvedValue(false);

        const req = {
            params: { id: invitationId },
            query: {},
            route: { path: '/api/v1/invite/:id' },
            originalUrl: '/api/v1/invite/:id',
            header: vi.fn(),
            session: { passport: {}, save: vi.fn((callback: (err?: Error) => void) => callback()) }
        } as unknown as Request;
        const status = vi.fn().mockReturnThis();
        const res = { locals: { user: { id: 2, email: 'invitee@example.com' } }, status, send: vi.fn().mockReturnThis() } as unknown as Response;

        await acceptInvite(req, res, vi.fn());

        expect(mockEnvironmentRolesEnabled).not.toHaveBeenCalled();
        expect(status).toHaveBeenCalledWith(200);
    });
});
