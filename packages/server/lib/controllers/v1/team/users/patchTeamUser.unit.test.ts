import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Ok, roles } from '@nangohq/utils';

import { envs } from '../../../../env.js';
import { patchTeamUser } from './patchTeamUser.js';

import type * as NangoUtils from '@nangohq/utils';
import type { Request, Response } from 'express';

const { mockGetEnvironmentsByAccountId, mockGetUserByIdAndAccountId, mockHasEnvironmentRoles, mockUpdateUser } = vi.hoisted(() => {
    return {
        mockGetEnvironmentsByAccountId: vi.fn(),
        mockHasEnvironmentRoles: vi.fn(),
        mockGetUserByIdAndAccountId: vi.fn(),
        mockUpdateUser: vi.fn()
    };
});

vi.mock('@nangohq/shared', () => ({
    productTracking: { track: vi.fn() },
    environmentService: { getEnvironmentsByAccountId: mockGetEnvironmentsByAccountId },
    userService: {
        getUserByIdAndAccountId: mockGetUserByIdAndAccountId,
        update: mockUpdateUser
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

const nonDefaultRole = roles.find((role) => role !== envs.DEFAULT_USER_ROLE);

if (!nonDefaultRole) {
    throw new Error('Expected a non-default role for team user tests');
}

describe('patchTeamUser', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetUserByIdAndAccountId.mockResolvedValue({ id: 5, account_id: 1, role: envs.DEFAULT_USER_ROLE });
        mockUpdateUser.mockResolvedValue({ id: 5, account_id: 1, role: nonDefaultRole });
    });

    it('allows non-default role updates when plan mode is disabled', async () => {
        const req = {
            params: { id: 5 },
            body: { role: nonDefaultRole },
            query: { env: 'dev' },
            route: { path: '/api/v1/team/users/:id' },
            originalUrl: '/api/v1/team/users/5',
            header: vi.fn()
        } as unknown as Request;
        const status = vi.fn().mockReturnThis();
        const send = vi.fn().mockReturnThis();
        const res = {
            locals: {
                account: { id: 1 },
                user: { id: 2 },
                plan: null
            },
            status,
            send
        } as unknown as Response;

        await patchTeamUser(req, res, vi.fn());

        expect(mockUpdateUser).toHaveBeenCalledWith({ id: 5, role: nonDefaultRole, environment_ids: null });
        expect(status).toHaveBeenCalledWith(200);
        expect(send).toHaveBeenCalledWith({ data: { success: true } });
    });

    describe('environment roles', () => {
        function request(body: Record<string, unknown>) {
            const status = vi.fn().mockReturnThis();
            const send = vi.fn().mockReturnThis();
            const req = {
                params: { id: 5 },
                body,
                query: { env: 'dev' },
                route: { path: '/api/v1/team/users/:id' },
                originalUrl: '/api/v1/team/users/5',
                header: vi.fn()
            } as unknown as Request;
            const res = { locals: { account: { id: 1, uuid: 'account-uuid' }, user: { id: 2 }, plan: null }, status, send } as unknown as Response;
            return { req, res, status, send };
        }

        beforeEach(() => {
            mockHasEnvironmentRoles.mockResolvedValue(true);
            // Environment 7 was deleted: only 9 and 11 exist.
            mockGetEnvironmentsByAccountId.mockResolvedValue(Ok([{ id: 9 }, { id: 11 }]));
            mockGetUserByIdAndAccountId.mockResolvedValue({ id: 5, account_id: 1, role: 'environment_admin', environment_ids: [7, 9] });
        });

        it('keeps the list when it is not sent, deleted environments included', async () => {
            const { req, res, status } = request({ role: 'environment_viewer' });
            await patchTeamUser(req, res, vi.fn());
            expect(mockUpdateUser).toHaveBeenCalledWith({ id: 5, role: 'environment_viewer', environment_ids: [7, 9] });
            expect(status).toHaveBeenCalledWith(200);
        });

        it('accepts a deleted environment the member already has, and rejects a new unknown one', async () => {
            const kept = request({ role: 'environment_admin', environment_ids: [7, 11] });
            await patchTeamUser(kept.req, kept.res, vi.fn());
            expect(mockUpdateUser).toHaveBeenCalledWith({ id: 5, role: 'environment_admin', environment_ids: [7, 11] });

            mockUpdateUser.mockClear();
            const unknown = request({ role: 'environment_admin', environment_ids: [8] });
            await patchTeamUser(unknown.req, unknown.res, vi.fn());
            expect(unknown.status).toHaveBeenCalledWith(400);
            expect(mockUpdateUser).not.toHaveBeenCalled();
        });

        it('requires at least one environment', async () => {
            mockGetUserByIdAndAccountId.mockResolvedValue({ id: 5, account_id: 1, role: 'production_support', environment_ids: null });
            const { req, res, status, send } = request({ role: 'environment_admin' });
            await patchTeamUser(req, res, vi.fn());
            expect(status).toHaveBeenCalledWith(400);
            expect(send).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ code: 'environment_ids_required' }) }));
            expect(mockUpdateUser).not.toHaveBeenCalled();
        });

        it('rejects a list on the other roles, and clears it when changing to them', async () => {
            const listed = request({ role: 'development_full_access', environment_ids: [9] });
            await patchTeamUser(listed.req, listed.res, vi.fn());
            expect(listed.send).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ code: 'environment_ids_not_allowed' }) }));

            const cleared = request({ role: 'administrator' });
            await patchTeamUser(cleared.req, cleared.res, vi.fn());
            expect(mockUpdateUser).toHaveBeenCalledWith({ id: 5, role: 'administrator', environment_ids: null });
        });

        it('refuses environment roles while the feature flag is off', async () => {
            mockHasEnvironmentRoles.mockResolvedValue(false);
            const { req, res, status } = request({ role: 'environment_admin', environment_ids: [9] });
            await patchTeamUser(req, res, vi.fn());
            expect(status).toHaveBeenCalledWith(403);
            expect(mockUpdateUser).not.toHaveBeenCalled();
        });
    });
});
