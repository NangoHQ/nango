import { describe, expect, it } from 'vitest';

import { authorizeIn } from './authorize.js';
import { ROLES } from './roles.js';
import { isAccountScope, ISSUABLE_SCOPES, PRIVATE_SCOPES } from './scopes.js';

import type { Role } from '@nangohq/types';

const ACCOUNT_ID = 1;
const prod = { id: 5, account_id: ACCOUNT_ID, is_production: true };
const dev = { id: 9, account_id: ACCOUNT_ID, is_production: false };

const ALL_SCOPES = [...ISSUABLE_SCOPES, ...PRIVATE_SCOPES];
const ENVIRONMENT_SCOPES = ALL_SCOPES.filter((scope) => !isAccountScope(scope));
const ACCOUNT_SCOPES = ALL_SCOPES.filter(isAccountScope);
const ROLE_NAMES = Object.keys(ROLES) as Role[];

function allows(role: Role, scope: (typeof ALL_SCOPES)[number], environment: typeof prod): boolean {
    return authorizeIn({ subject: { type: 'user', id: 'role' }, accountId: ACCOUNT_ID, grants: ROLES[role] }, scope, environment);
}

const denied = (role: Role, scopes: typeof ALL_SCOPES, environment: typeof prod) => scopes.filter((scope) => !allows(role, scope, environment));
const allowed = (role: Role, scopes: typeof ALL_SCOPES, environment: typeof prod) => scopes.filter((scope) => allows(role, scope, environment));

describe('administrator', () => {
    it('reaches everything, production included', () => {
        expect(denied('administrator', ENVIRONMENT_SCOPES, prod)).toEqual([]);
        expect(denied('administrator', ACCOUNT_SCOPES, dev)).toEqual([]);
    });
});

describe('environment_admin', () => {
    it('reaches every environment scope but deleting it, production included', () => {
        expect(denied('environment_admin', ENVIRONMENT_SCOPES, prod)).toEqual(['environment:delete']);
        expect(denied('environment_admin', ENVIRONMENT_SCOPES, dev)).toEqual(['environment:delete']);
    });

    // Anything on the account could widen its own reach: inviting members, creating environments, account keys.
    it('holds nothing on the account', () => {
        expect(allowed('environment_admin', ACCOUNT_SCOPES, dev)).toEqual([]);
    });
});

describe('environment_reader and environment_viewer', () => {
    const CREDENTIAL_SCOPES = ENVIRONMENT_SCOPES.filter((scope) => /credentials|variables:read/.test(scope));

    it('only read', () => {
        for (const role of ['environment_reader', 'environment_viewer'] as const) {
            expect(allowed(role, ENVIRONMENT_SCOPES, prod).filter((scope) => !/:(list|read)\w*$/.test(scope))).toEqual([]);
            expect(allowed(role, ACCOUNT_SCOPES, dev)).toEqual([]);
        }
    });

    // Reading the environment's keys would let a read-only member write with them.
    it('never read the environment keys', () => {
        expect(allowed('environment_reader', ['environment:settings:read_secret'], prod)).toEqual([]);
        expect(allowed('environment_viewer', ['environment:settings:read_secret'], prod)).toEqual([]);
    });

    it('differ only in credentials and variable values', () => {
        expect(denied('environment_reader', CREDENTIAL_SCOPES, prod)).toEqual([]);
        expect(allowed('environment_viewer', CREDENTIAL_SCOPES, prod)).toEqual([]);
        const viewing = allowed('environment_viewer', ENVIRONMENT_SCOPES, prod);
        expect(allowed('environment_reader', ENVIRONMENT_SCOPES, prod).filter((scope) => !viewing.includes(scope))).toEqual(CREDENTIAL_SCOPES);
    });

    // Production or not makes no difference: the member's list decides where they apply.
    it('apply the same in production and non-production', () => {
        expect(allowed('environment_viewer', ENVIRONMENT_SCOPES, dev)).toEqual(allowed('environment_viewer', ENVIRONMENT_SCOPES, prod));
    });
});

describe('production_support', () => {
    // Snapshotted rather than derived from `ROLES`, which would assert the table against itself.
    it('keeps only these reads in production', () => {
        expect(allowed('production_support', ENVIRONMENT_SCOPES, prod)).toMatchInlineSnapshot(`
          [
            "environment:integrations:list",
            "environment:integrations:read",
            "environment:connections:list",
            "environment:connections:read",
            "environment:syncs:execute",
            "environment:functions:list",
            "environment:functions:read",
            "environment:logs:read",
            "environment:api_keys:list",
            "environment:settings:read",
          ]
        `);
    });

    it('reaches the whole namespace outside production', () => {
        expect(denied('production_support', ENVIRONMENT_SCOPES, dev)).toEqual([]);
    });

    it('holds the audit trail and the installation info and nothing else on the account', () => {
        expect(allowed('production_support', ACCOUNT_SCOPES, dev)).toEqual(['account:audit_trail:read', 'account:installation:read']);
    });
});

describe('development_full_access', () => {
    it('reaches no production and no account', () => {
        expect(allowed('development_full_access', ENVIRONMENT_SCOPES, prod)).toEqual([]);
        expect(allowed('development_full_access', ACCOUNT_SCOPES, dev)).toEqual([]);
    });

    it('reaches the whole namespace outside production', () => {
        expect(denied('development_full_access', ENVIRONMENT_SCOPES, dev)).toEqual([]);
    });
});

describe('every role', () => {
    it.each(ROLE_NAMES)('%s selects environments by tier, never by id', (role) => {
        const selectors = ROLES[role].flatMap((grant) => grant.where);
        expect(selectors.filter((where) => /^env:\d+$/.test(where))).toEqual([]);
    });
});
