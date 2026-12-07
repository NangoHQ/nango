import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getEnvironmentRolesAvailability } from './rbac.js';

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
