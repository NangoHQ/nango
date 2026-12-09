import { expandIssuable, isAccountScope } from './scopes.js';
import { isIssuableWhere, targetForScope, whereContains } from './where.js';

import type { Scope, ScopeSelector } from './scopes.js';
import type { Target, TargetEnvironment, WhereSelector } from './where.js';

export interface Grant {
    can: ScopeSelector[];
    where: WhereSelector[];
    /**
     * Narrows `where`: when set, the target must also match one of these.
     * Used to limit a role to specific environments without changing what the role allows.
     */
    within?: WhereSelector[];
}

export interface PrincipalSubject {
    type: 'user' | 'api_key' | 'connect_session';
    id: string;
    display?: string;
}

export interface Principal {
    subject: PrincipalSubject;
    accountId: number;
    grants: readonly Grant[];
}

/** Whether any granted selector covers `required`. */
export function scopeMatches(granted: readonly ScopeSelector[], required: Scope): boolean {
    for (const scope of granted) {
        if (scope === required) {
            return true;
        }
        if (scope.endsWith(':*') && required.startsWith(scope.slice(0, -1))) {
            return true;
        }
    }
    return false;
}

export function authorize(principal: Principal, scope: Scope, target: Target): boolean {
    if (principal.accountId !== target.accountId) {
        return false;
    }
    return principal.grants.some(
        (grant) =>
            scopeMatches(grant.can, scope) &&
            grant.where.some((where) => whereContains(where, target)) &&
            (!grant.within || grant.within.some((where) => whereContains(where, target)))
    );
}

/**
 * Limits every environment grant to the given environments. Account grants are left as they are.
 * An empty or missing list means no limit.
 */
export function limitToEnvironments(grants: readonly Grant[], environmentIds: readonly number[] | null | undefined): readonly Grant[] {
    if (!environmentIds || environmentIds.length === 0) {
        return grants;
    }
    return limitWithin(
        grants,
        environmentIds.map((id): WhereSelector => `env:${id}`)
    );
}

/**
 * Limits every environment grant to the given selectors, such as `env:9` or `env:production`. Account grants are left as they are.
 * An empty list means no limit, so callers that mean "nowhere" must not call this.
 * On a grant that is already limited, only selectors in both lists are kept, which can only narrow it.
 */
export function limitWithin(grants: readonly Grant[], within: readonly WhereSelector[]): readonly Grant[] {
    if (within.length === 0) {
        return grants;
    }
    return grants.map((grant) => {
        if (grant.where.includes('account')) {
            return grant;
        }
        // Applied to a grant that is already limited, keep only what both lists allow.
        return { ...grant, within: grant.within ? grant.within.filter((where) => within.includes(where)) : [...within] };
    });
}

/** An account scope needs no environment. An environment scope with none to answer against is a no. */
export function authorizeIn(principal: Principal, scope: Scope, environment: TargetEnvironment | null): boolean {
    if (!environment && !isAccountScope(scope)) {
        return false;
    }
    return authorize(principal, scope, targetForScope(scope, principal.accountId, environment));
}

/**
 * A grant for a credential issued to a customer.
 * Selectors are resolved here rather than trusted, so a stored wildcard can never reach a private scope
 * or a tier. Anything unresolvable is dropped, leaving a grant that authorizes nothing.
 */
export function issuedGrant(scopes: readonly ScopeSelector[], where: readonly WhereSelector[]): Grant {
    return { can: expandIssuable(scopes), where: where.filter(isIssuableWhere) };
}
