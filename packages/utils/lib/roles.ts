import type { EnvironmentRoleName, GlobalRole, Role } from '@nangohq/types';

export const roles = [
    'administrator',
    'production_support',
    'development_full_access',
    'environment_admin',
    'environment_reader',
    'environment_viewer'
] as const satisfies readonly Role[];

export const globalRoles = ['administrator', 'production_support', 'development_full_access'] as const satisfies readonly GlobalRole[];

export const environmentRoleNames = ['environment_admin', 'environment_reader', 'environment_viewer'] as const satisfies readonly EnvironmentRoleName[];
