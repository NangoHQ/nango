import type { Grant } from './authorize.js';
import type { Role } from '@nangohq/types';

/**
 * Roles as grant sets.
 */
export const ROLES: Record<Role, Grant[]> = {
    administrator: [
        { can: ['environment:*'], where: ['env:*'] },
        { can: ['account:*'], where: ['account'] }
    ],

    // Everything inside environments, production included, and nothing on the account. Meant to be limited to the
    // environments a team owns: unlike administrator, it holds nothing that could widen its own reach.
    environment_admin: [{ can: ['environment:*'], where: ['env:*'] }],

    production_support: [
        { can: ['environment:*'], where: ['env:non-production'] },
        {
            can: [
                'environment:integrations:list',
                'environment:integrations:read',
                'environment:connections:list',
                'environment:connections:read',
                'environment:functions:list',
                'environment:functions:read',
                'environment:logs:read',
                'environment:settings:read',
                'environment:api_keys:list',
                'environment:syncs:execute' // the playground
            ],
            where: ['env:production']
        },
        { can: ['account:audit_trail:read', 'account:installation:read'], where: ['account'] }
    ],

    development_full_access: [{ can: ['environment:*'], where: ['env:non-production'] }]
};
