import { isEnvironmentRole } from './roles.js';

import type { WhereSelector } from './where.js';
import type { AssignableUserRole, EnvironmentRole, EnvironmentRoles, EnvironmentScope, GlobalRole, Role, UserRole } from '@nangohq/types';

export function hasEnvironmentRoles(role: UserRole): role is EnvironmentRoles {
    return Array.isArray(role);
}

/** Exactly one column is set. */
export interface UserRoleColumns {
    role: GlobalRole | null;
    environment_roles: EnvironmentRole[] | null;
}

/** Null when no role is held. */
export function userRoleFromColumns(row: UserRoleColumns): UserRole | null {
    if (row.environment_roles && row.environment_roles.length > 0) {
        return row.environment_roles as EnvironmentRoles;
    }
    return row.role;
}

export function userRoleToColumns(role: UserRole): UserRoleColumns {
    return hasEnvironmentRoles(role) ? { role: null, environment_roles: role } : { role, environment_roles: null };
}

export function roleNames(role: UserRole): Role[] {
    return hasEnvironmentRoles(role) ? role.map((entry) => entry.role) : [role];
}

/** Empty when the role covers no environments. */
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

/** The dashboard edits one role at a time; with several environment roles, it shows the first. */
export function toSingleRole(role: UserRole): { role: Role; environments: EnvironmentScope } {
    if (hasEnvironmentRoles(role)) {
        const environments = role[0].environments;
        return { role: role[0].role, environments: Array.isArray(environments) ? [...environments] : environments };
    }
    return { role, environments: [] };
}

/** Null for an environment role with no environments. */
export function fromSingleRole(role: Role, environments: EnvironmentScope): AssignableUserRole | null {
    if (!isEnvironmentRole(role)) {
        return role;
    }
    if (Array.isArray(environments) && environments.length === 0) {
        return null;
    }
    return [{ role, environments: Array.isArray(environments) ? [...environments] : environments }];
}
