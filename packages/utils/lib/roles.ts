import type { Role } from '@nangohq/types';

export const roles = ['administrator', 'environment_admin', 'production_support', 'development_full_access'] as const satisfies readonly Role[];
