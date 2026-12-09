import { isEnvironmentRole } from './roles.js';

import type { WhereSelector } from './where.js';
import type { EnvironmentRole, EnvironmentScope, GlobalRole, Role, UserRole } from '@nangohq/types';

export type EnvironmentRoles = Exclude<UserRole, GlobalRole>;

export function hasEnvironmentRoles(role: UserRole): role is EnvironmentRoles {
    return Array.isArray(role);
}

/** How a member or invitation stores its role: exactly one of the two columns is set. */
export interface UserRoleColumns {
    role: GlobalRole | null;
    environment_roles: EnvironmentRole[] | null;
}

/** Reads a member's or invitation's role from its columns. Null when they hold no role, which grants nothing. */
export function userRoleFromColumns(row: UserRoleColumns): UserRole | null {
    if (row.environment_roles && row.environment_roles.length > 0) {
        return row.environment_roles as EnvironmentRoles;
    }
    return row.role;
}

export function userRoleToColumns(role: UserRole): UserRoleColumns {
    return hasEnvironmentRoles(role) ? { role: null, environment_roles: role } : { role, environment_roles: null };
}

/** The role names a member holds, for display and analytics. */
export function roleNames(role: UserRole): Role[] {
    return hasEnvironmentRoles(role) ? role.map((entry) => entry.role) : [role];
}

/** Where an environment role's environments are, as grant selectors. Empty when it covers none. */
export function environmentScopeToWhere(environments: EnvironmentScope): WhereSelector[] {
    switch (environments) {
        case 'all':
            return ['env:*'];
        case 'production':
            return ['env:production'];
        case 'non-production':
            return ['env:non-production'];
        default:
            return environments.map((id): WhereSelector => `env:${id}`);
    }
}

/**
 * The dashboard assigns one role at a time: an account-wide role, or one environment role with its environments.
 * These convert between that and a UserRole. A member with several environment roles shows the first.
 */
export function toSingleRole(role: UserRole): { role: Role; environments: EnvironmentScope } {
    if (hasEnvironmentRoles(role)) {
        const environments = role[0].environments;
        return { role: role[0].role, environments: Array.isArray(environments) ? [...environments] : environments };
    }
    return { role, environments: [] };
}

/** Null when an environment role covers no environments, which isn't a role a member can be given. */
export function fromSingleRole(role: Role, environments: EnvironmentScope): UserRole | null {
    if (!isEnvironmentRole(role)) {
        return role;
    }
    if (Array.isArray(environments) && environments.length === 0) {
        return null;
    }
    return [{ role, environments: Array.isArray(environments) ? [...environments] : environments }];
}
