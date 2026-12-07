import type { Role } from '@nangohq/types';

export const roles = [
    'administrator',
    'production_support',
    'development_full_access',
    'environment_admin',
    'environment_reader',
    'environment_viewer'
] as const satisfies readonly Role[];

/**
 * Roles a member can get without being given environments: the default role for signups and SSO.
 * Environment roles need a list, which those paths can't provide.
 */
export const defaultableRoles = ['administrator', 'production_support', 'development_full_access'] as const satisfies readonly Role[];
