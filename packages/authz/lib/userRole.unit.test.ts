import { describe, expect, it } from 'vitest';

import { environmentScopeToWhere, fromSingleRole, hasEnvironmentRoles, roleNames, toSingleRole, userRoleFromColumns, userRoleToColumns } from './userRole.js';

import type { UserRole } from '@nangohq/types';

describe('userRoleFromColumns', () => {
    it('reads an account-wide role', () => {
        expect(userRoleFromColumns({ role: 'production_support', environment_roles: null })).toBe('production_support');
    });

    it('reads environment roles', () => {
        const environmentRoles = [{ role: 'environment_viewer' as const, environments: [9] }];
        expect(userRoleFromColumns({ role: null, environment_roles: environmentRoles })).toEqual(environmentRoles);
    });

    it('prefers environment roles when both columns are set', () => {
        const environmentRoles = [{ role: 'environment_admin' as const, environments: 'all' as const }];
        expect(userRoleFromColumns({ role: 'administrator', environment_roles: environmentRoles })).toEqual(environmentRoles);
    });

    it('treats an empty list of environment roles as not set', () => {
        expect(userRoleFromColumns({ role: 'administrator', environment_roles: [] })).toBe('administrator');
    });

    it('is null when neither column holds a role', () => {
        expect(userRoleFromColumns({ role: null, environment_roles: null })).toBeNull();
        expect(userRoleFromColumns({ role: null, environment_roles: [] })).toBeNull();
    });
});

describe('userRoleToColumns', () => {
    it('round-trips both kinds of role', () => {
        const roles: UserRole[] = ['administrator', [{ role: 'environment_reader', environments: 'production' }]];
        for (const role of roles) {
            expect(userRoleFromColumns(userRoleToColumns(role))).toEqual(role);
        }
    });

    it('sets exactly one column', () => {
        expect(userRoleToColumns('development_full_access')).toEqual({ role: 'development_full_access', environment_roles: null });
        expect(userRoleToColumns([{ role: 'environment_viewer', environments: [3] }])).toEqual({
            role: null,
            environment_roles: [{ role: 'environment_viewer', environments: [3] }]
        });
    });
});

describe('roleNames and hasEnvironmentRoles', () => {
    it('lists every role a member holds', () => {
        expect(roleNames('administrator')).toEqual(['administrator']);
        expect(
            roleNames([
                { role: 'environment_admin', environments: [1] },
                { role: 'environment_viewer', environments: 'production' }
            ])
        ).toEqual(['environment_admin', 'environment_viewer']);
    });

    it('tells environment roles from an account-wide role', () => {
        expect(hasEnvironmentRoles('administrator')).toBe(false);
        expect(hasEnvironmentRoles([{ role: 'environment_viewer', environments: [1] }])).toBe(true);
    });
});

describe('environmentScopeToWhere', () => {
    it('maps groups and specific environments to selectors', () => {
        expect(environmentScopeToWhere('all')).toEqual(['env:*']);
        expect(environmentScopeToWhere('production')).toEqual(['env:production']);
        expect(environmentScopeToWhere('non-production')).toEqual(['env:non-production']);
        expect(environmentScopeToWhere([4, 7])).toEqual(['env:4', 'env:7']);
    });

    it('is empty when a role covers no environments', () => {
        expect(environmentScopeToWhere([])).toEqual([]);
    });
});

describe('toSingleRole', () => {
    it('gives an account-wide role no environments', () => {
        expect(toSingleRole('administrator')).toEqual({ role: 'administrator', environments: [] });
    });

    it('keeps only the first environment role', () => {
        expect(
            toSingleRole([
                { role: 'environment_reader', environments: [2, 5] },
                { role: 'environment_admin', environments: 'all' }
            ])
        ).toEqual({ role: 'environment_reader', environments: [2, 5] });
    });

    it('copies the environment list rather than sharing it', () => {
        const environments = [2];
        const single = toSingleRole([{ role: 'environment_viewer', environments }]);
        expect(single.environments).not.toBe(environments);
    });
});

describe('fromSingleRole', () => {
    it('returns an account-wide role as it is, ignoring environments', () => {
        expect(fromSingleRole('production_support', [3])).toBe('production_support');
    });

    it('wraps an environment role with its environments', () => {
        expect(fromSingleRole('environment_viewer', [3, 4])).toEqual([{ role: 'environment_viewer', environments: [3, 4] }]);
        expect(fromSingleRole('environment_admin', 'non-production')).toEqual([{ role: 'environment_admin', environments: 'non-production' }]);
    });

    it('is null for an environment role with no environments', () => {
        expect(fromSingleRole('environment_reader', [])).toBeNull();
    });
});
