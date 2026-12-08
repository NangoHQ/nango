import type { EnvironmentRoleName, GlobalRole, Role } from '@nangohq/types';

export const roles = [
    'administrator',
    'production_support',
    'development_full_access',
    'environment_admin',
    'environment_reader',
    'environment_viewer'
] as const satisfies readonly Role[];

/** Roles that apply across the account. The default role for signups and SSO is one of them. */
export const globalRoles = ['administrator', 'production_support', 'development_full_access'] as const satisfies readonly GlobalRole[];

/** Roles that apply only in the environments they list. */
export const environmentRoleNames = ['environment_admin', 'environment_reader', 'environment_viewer'] as const satisfies readonly EnvironmentRoleName[];
