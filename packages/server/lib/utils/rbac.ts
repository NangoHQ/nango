import db from '@nangohq/database';
import { environmentService, getPlan } from '@nangohq/shared';
import { Err, flagHasPlan, flags, Ok } from '@nangohq/utils';

import type { DBPlan, Role } from '@nangohq/types';
import type { Result } from '@nangohq/utils';

export async function hasRbac({ accountId, plan }: { accountId: DBPlan['account_id']; plan?: Pick<DBPlan, 'has_rbac'> | null }): Promise<Result<boolean>> {
    if (!flagHasPlan) {
        return Ok(flags.hasPaidFeaturesWithoutPlan);
    }

    if (plan) {
        return Ok(plan.has_rbac);
    }

    const planRes = await getPlan(db.knex, { accountId });
    if (planRes.isErr()) {
        return Err(planRes.error);
    }

    return Ok(planRes.value.has_rbac);
}

export type EnvironmentIdsError = 'environment_ids_not_allowed_for_administrator' | 'unknown_environment';

export const environmentIdsMessage: Record<EnvironmentIdsError, string> = {
    environment_ids_not_allowed_for_administrator: 'Administrators have access to every environment and cannot be limited to some',
    unknown_environment: 'One or more environments do not exist in this team'
};

/**
 * Checks a list of environments a role is limited to, and normalizes it for storage.
 * An empty or missing list means no limit and is stored as null. Administrators can't be limited:
 * their account-level permissions can't be scoped to an environment.
 */
export async function resolveEnvironmentIds({
    accountId,
    role,
    environmentIds,
    alreadyHeld
}: {
    accountId: number;
    role: Role;
    environmentIds: number[] | null | undefined;
    /**
     * Ids the member already has. They are accepted even if their environment was deleted since:
     * a deleted environment's id never matches, and dropping it could empty the list and remove the limit.
     */
    alreadyHeld?: readonly number[] | null | undefined;
}): Promise<{ ok: true; environmentIds: number[] | null } | { ok: false; error: EnvironmentIdsError }> {
    if (!environmentIds || environmentIds.length === 0) {
        return { ok: true, environmentIds: null };
    }
    if (role === 'administrator') {
        return { ok: false, error: 'environment_ids_not_allowed_for_administrator' };
    }

    const environmentsRes = await environmentService.getEnvironmentsByAccountId(accountId);
    if (environmentsRes.isErr()) {
        throw environmentsRes.error;
    }
    const known = new Set(environmentsRes.value.map((env) => env.id));
    const unique = [...new Set(environmentIds)].sort((a, b) => a - b);
    const held = new Set(alreadyHeld ?? []);
    if (unique.some((id) => !known.has(id) && !held.has(id))) {
        return { ok: false, error: 'unknown_environment' };
    }
    return { ok: true, environmentIds: unique };
}
