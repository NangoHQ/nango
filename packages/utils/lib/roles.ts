import type { Role } from '@nangohq/types';

export const roles = [
    'administrator',
    'production_support',
    'development_full_access',
    'environment_admin',
    'environment_reader',
    'environment_viewer'
] as const satisfies readonly Role[];
