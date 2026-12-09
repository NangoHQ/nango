import { beforeEach, describe, expect, it, vi } from 'vitest';

import { globalRoles, Ok } from '@nangohq/utils';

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

const nonDefaultRole = globalRoles.find((role) => role !== envs.DEFAULT_USER_ROLE);

if (!nonDefaultRole) {
    throw new Error('Expected a non-default role for team user tests');
}

describe('patchTeamUser', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetUserByIdAndAccountId.mockResolvedValue({ id: 5, account_id: 1, role: envs.DEFAULT_USER_ROLE, environment_roles: null });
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

        expect(mockUpdateUser).toHaveBeenCalledWith({ id: 5, role: nonDefaultRole });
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

        const roleIn = (role: string, environments: number[]) => [{ role, environments }];

        beforeEach(() => {
            mockHasEnvironmentRoles.mockResolvedValue(true);
            // Only environments 9 and 11 exist.
            mockGetEnvironmentsByAccountId.mockResolvedValue(Ok([{ id: 9 }, { id: 11 }]));
            mockGetUserByIdAndAccountId.mockResolvedValue({ id: 5, account_id: 1, role: null, environment_roles: roleIn('environment_admin', [7, 9]) });
        });

        it('stores an environment role with its environments sorted and without duplicates', async () => {
            const { req, res, status } = request({ role: roleIn('environment_viewer', [11, 9, 11]) });
            await patchTeamUser(req, res, vi.fn());
            expect(mockUpdateUser).toHaveBeenCalledWith({ id: 5, role: roleIn('environment_viewer', [9, 11]) });
            expect(status).toHaveBeenCalledWith(200);
        });

        it('rejects an environment that is not in the team', async () => {
            const { req, res, status, send } = request({ role: roleIn('environment_admin', [7, 11]) });
            await patchTeamUser(req, res, vi.fn());
            expect(status).toHaveBeenCalledWith(400);
            expect(send).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ code: 'unknown_environment' }) }));
            expect(mockUpdateUser).not.toHaveBeenCalled();
        });

        it('stores a group of environments as it is', async () => {
            const { req, res, status } = request({ role: [{ role: 'environment_viewer', environments: 'non-production' }] });
            await patchTeamUser(req, res, vi.fn());
            expect(mockUpdateUser).toHaveBeenCalledWith({ id: 5, role: [{ role: 'environment_viewer', environments: 'non-production' }] });
            expect(mockGetEnvironmentsByAccountId).not.toHaveBeenCalled();
            expect(status).toHaveBeenCalledWith(200);
        });

        it('rejects an unknown group', async () => {
            const { req, res, status } = request({ role: [{ role: 'environment_viewer', environments: 'staging' }] });
            await patchTeamUser(req, res, vi.fn());
            expect(status).toHaveBeenCalledWith(400);
            expect(mockUpdateUser).not.toHaveBeenCalled();
        });

        it('requires at least one environment', async () => {
            const { req, res, status } = request({ role: roleIn('environment_admin', []) });
            await patchTeamUser(req, res, vi.fn());
            expect(status).toHaveBeenCalledWith(400);
            expect(mockUpdateUser).not.toHaveBeenCalled();
        });

        it('rejects more than one environment role for now', async () => {
            const { req, res, send } = request({ role: [...roleIn('environment_admin', [9]), ...roleIn('environment_viewer', [11])] });
            await patchTeamUser(req, res, vi.fn());
            expect(send).toHaveBeenCalledWith(
                expect.objectContaining({ error: expect.objectContaining({ code: 'multiple_environment_roles_not_supported' }) })
            );
            expect(mockUpdateUser).not.toHaveBeenCalled();
        });

        it('changes to an account-wide role', async () => {
            const { req, res, status } = request({ role: 'administrator' });
            await patchTeamUser(req, res, vi.fn());
            expect(mockUpdateUser).toHaveBeenCalledWith({ id: 5, role: 'administrator' });
            expect(status).toHaveBeenCalledWith(200);
        });

        it('refuses environment roles while the feature flag is off', async () => {
            mockHasEnvironmentRoles.mockResolvedValue(false);
            const { req, res, status } = request({ role: roleIn('environment_admin', [9]) });
            await patchTeamUser(req, res, vi.fn());
            expect(status).toHaveBeenCalledWith(403);
            expect(mockUpdateUser).not.toHaveBeenCalled();
        });
    });
});
