import { authorize, isEnvironmentRole, issuedGrant, limitToEnvironments, ROLES, targetForScope } from '@nangohq/authz';
import { flagHasPlan, flags } from '@nangohq/utils';

import type { RequestLocals } from '../utils/express.js';
import type { Grant, Principal, PrincipalSubject, Scope, ScopeSelector, WhereSelector } from '@nangohq/authz';
import type { ApiKeyPrincipal, DBUser, Role } from '@nangohq/types';

function rbacApplies(locals: { plan?: { has_rbac: boolean } | null }): boolean {
    if (!flags.hasAuthRoles) {
        return false;
    }
    if (!flagHasPlan) {
        return flags.hasPaidFeaturesWithoutPlan;
    }
    return Boolean(locals.plan?.has_rbac);
}

/**
 * Generates grants from an API key based on its scopes and environment IDs.
 */
function grantsForKey(key: ApiKeyPrincipal): Grant[] {
    const selectors = key.scopes as ScopeSelector[];
    const environments = key.environmentIds.map((id): WhereSelector => `env:${id}`);

    return [
        issuedGrant(
            selectors.filter((scope) => scope.startsWith('environment:')),
            environments
        ),
        issuedGrant(
            selectors.filter((scope) => scope.startsWith('account:')),
            ['account']
        )
    ].filter((grant) => grant.can.length > 0);
}

function subjectForKey(key: ApiKeyPrincipal): PrincipalSubject {
    return {
        type: key.source === 'connect_session' ? 'connect_session' : 'api_key',
        id: key.subjectId ?? String(key.keyId ?? key.source),
        ...(key.displayName ? { display: key.displayName } : {})
    };
}

/**
 * The grants behind the current request, or null when nothing authenticated well enough to have any.
 */
export function buildPrincipal(locals: Partial<RequestLocals>): Principal | null {
    const account = locals.account;
    if (!account) {
        return null;
    }

    const user = locals.user;
    if (user) {
        return {
            subject: { type: 'user', id: String(user.id), display: user.email },
            accountId: account.id,
            grants: grantsForUser(user, locals.plan)
        };
    }

    const key = locals.apiKeyPrincipal;
    if (key) {
        return { subject: subjectForKey(key), accountId: account.id, grants: grantsForKey(key) };
    }

    return null;
}

/** Administrator grants when RBAC does not apply. */
export function grantsForRole(role: Role, plan?: { has_rbac: boolean } | null): readonly Grant[] {
    return ROLES[rbacApplies({ plan: plan ?? null }) ? role : 'administrator'];
}

/**
 * A user's grants. An environment role applies only in the user's listed environments, and in none without a list.
 * Other roles ignore the list. Nothing is limited when RBAC does not apply, because every user is then an administrator.
 */
export function grantsForUser(user: Pick<DBUser, 'role' | 'environment_ids'>, plan?: { has_rbac: boolean } | null): readonly Grant[] {
    const grants = grantsForRole(user.role, plan);
    if (!rbacApplies({ plan: plan ?? null }) || !isEnvironmentRole(user.role)) {
        return grants;
    }
    // Fail closed: an empty list would otherwise mean no limit.
    if (!user.environment_ids || user.environment_ids.length === 0) {
        return [];
    }
    return limitToEnvironments(grants, user.environment_ids);
}

/** `buildPrincipal`, computed once per request and kept on locals for later handlers. */
export function principalFor(locals: Partial<RequestLocals>): Principal | null {
    if (locals.principal === undefined) {
        locals.principal = buildPrincipal(locals);
    }
    return locals.principal;
}

export class MissingPrincipalError extends Error {
    readonly scope: Scope;

    constructor(scope: Scope) {
        super('missing_principal');
        this.name = 'MissingPrincipalError';
        this.scope = scope;
    }
}

export function principalCan(locals: Partial<RequestLocals>, scope: Scope): boolean {
    const principal = principalFor(locals);
    if (!principal) {
        throw new MissingPrincipalError(scope);
    }
    return authorize(principal, scope, targetForScope(scope, principal.accountId, locals.environment ?? null));
}
