import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getEnvironmentRolesAvailability, invitedRoleAllowed } from './rbac.js';

const { mockHasEnvironmentRoles } = vi.hoisted(() => ({ mockHasEnvironmentRoles: vi.fn() }));

vi.mock('@nangohq/feature-flags', () => ({
    getFlags: () => ({ hasEnvironmentRoles: mockHasEnvironmentRoles })
}));
vi.mock('@nangohq/shared', () => ({ environmentService: {}, getPlan: vi.fn() }));
vi.mock('@nangohq/database', () => ({ default: {} }));

describe('getEnvironmentRolesAvailability', () => {
    beforeEach(() => {
        mockHasEnvironmentRoles.mockReset();
    });

    it.each([
        [true, 'enabled'],
        [false, 'not_available']
    ])('flag %s -> %s', async (flag, expected) => {
        mockHasEnvironmentRoles.mockResolvedValue(flag);
        await expect(getEnvironmentRolesAvailability({ uuid: 'account-uuid' })).resolves.toBe(expected);
        expect(mockHasEnvironmentRoles).toHaveBeenCalledWith('account-uuid');
    });
});

describe('invitedRoleAllowed', () => {
    const environmentRoles = [{ role: 'environment_viewer' as const, environments: 'production' as const }] as const;

    beforeEach(() => {
        mockHasEnvironmentRoles.mockReset();
    });

    it('allows a global role without checking the flag', async () => {
        await expect(invitedRoleAllowed('administrator', null)).resolves.toBe(true);
        expect(mockHasEnvironmentRoles).not.toHaveBeenCalled();
    });

    it.each([true, false])('follows the flag for environment roles: %s', async (flag) => {
        mockHasEnvironmentRoles.mockResolvedValue(flag);
        await expect(invitedRoleAllowed([...environmentRoles], { uuid: 'account-uuid' })).resolves.toBe(flag);
    });

    it('refuses environment roles when the team is gone', async () => {
        await expect(invitedRoleAllowed([...environmentRoles], null)).resolves.toBe(false);
    });
});
