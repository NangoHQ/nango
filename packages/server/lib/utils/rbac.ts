import { isEnvironmentRole } from '@nangohq/authz';
import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { environmentService, getPlan } from '@nangohq/shared';
import { Err, flagHasPlan, flags, Ok } from '@nangohq/utils';

import type { DBPlan, EnvironmentRolesAvailability, Role } from '@nangohq/types';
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

export type EnvironmentIdsError = 'environment_ids_required' | 'environment_ids_not_allowed' | 'unknown_environment';

export const environmentIdsMessage: Record<EnvironmentIdsError, string> = {
    environment_ids_required: 'Environment roles need at least one environment',
    environment_ids_not_allowed: 'Only environment roles can be limited to environments',
    unknown_environment: 'One or more environments do not exist in this team'
};

/** Whether this account may assign environment roles: they are rolled out behind a feature flag. */
export async function environmentRolesEnabled(account: { uuid: string }): Promise<boolean> {
    return await getFlags().hasEnvironmentRoles(account.uuid);
}

/** The same answer as a status for the dashboard, which shows the roles either way and explains why they are blocked. */
export async function getEnvironmentRolesAvailability(account: { uuid: string }): Promise<EnvironmentRolesAvailability> {
    return (await environmentRolesEnabled(account)) ? 'enabled' : 'not_available';
}

/**
 * Checks the environments a member is given and normalizes them for storage.
 * Environment roles must have at least one. Other roles can't have any, and store null:
 * they keep applying by production and non-production.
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
    const hasList = Boolean(environmentIds && environmentIds.length > 0);
    if (!isEnvironmentRole(role)) {
        return hasList ? { ok: false, error: 'environment_ids_not_allowed' } : { ok: true, environmentIds: null };
    }
    if (!environmentIds || !hasList) {
        return { ok: false, error: 'environment_ids_required' };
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
