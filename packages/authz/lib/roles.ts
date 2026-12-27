import { PRIVATE_SCOPES, PUBLIC_ENVIRONMENT_SCOPES } from './scopes.js';

import type { Grant } from './authorize.js';
import type { Scope, ScopeSelector } from './scopes.js';
import type { Role } from '@nangohq/types';

/** Read-only, without secrets or credentials. */
const VIEW_SCOPES: ScopeSelector[] = [
    'environment:integrations:list',
    'environment:integrations:list_functions',
    'environment:integrations:read',
    'environment:connections:list',
    'environment:connections:read',
    'environment:syncs:read',
    'environment:functions:list',
    'environment:functions:read',
    'environment:records:read',
    'environment:logs:read',
    'environment:settings:read',
    'environment:api_keys:list'
];

/** Credentials and variable values. Not `settings:read_secret`: Nango's own keys can write. */
const SECRET_SCOPES: ScopeSelector[] = [
    'environment:integrations:list_credentials',
    'environment:integrations:read_credentials',
    'environment:connections:list_credentials',
    'environment:connections:read_credentials',
    'environment:variables:read'
];

/** Every environment scope except `environment:delete`. */
const ENVIRONMENT_ADMIN_SCOPES: Scope[] = [...PUBLIC_ENVIRONMENT_SCOPES, ...PRIVATE_SCOPES].filter(
    (scope) => scope.startsWith('environment:') && scope !== 'environment:delete'
);

/** Roles that only apply in the environments listed on the member. */
export const ENVIRONMENT_ROLES = ['environment_admin', 'environment_reader', 'environment_viewer'] as const satisfies readonly Role[];

export function isEnvironmentRole(role: Role): role is (typeof ENVIRONMENT_ROLES)[number] {
    return (ENVIRONMENT_ROLES as readonly Role[]).includes(role);
}

/**
 * Roles as grant sets.
 */
export const ROLES: Record<Role, Grant[]> = {
    administrator: [
        { can: ['environment:*'], where: ['env:*'] },
        { can: ['account:*'], where: ['account'] }
    ],

    // Narrowed to the member's environments at runtime.
    environment_admin: [{ can: ENVIRONMENT_ADMIN_SCOPES, where: ['env:*'] }],
    environment_reader: [{ can: [...VIEW_SCOPES, ...SECRET_SCOPES], where: ['env:*'] }],
    environment_viewer: [{ can: VIEW_SCOPES, where: ['env:*'] }],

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
