import * as z from 'zod';

import { hasEnvironmentRoles } from '@nangohq/authz';
import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { environmentService, getPlan } from '@nangohq/shared';
import { environmentRoleNames, Err, flagHasPlan, flags, globalRoles, Ok } from '@nangohq/utils';

import type { DBPlan, EnvironmentRolesAvailability, UserRole } from '@nangohq/types';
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

export type UserRoleError = 'multiple_environment_roles_not_supported' | 'unknown_environment';

export const userRoleMessage: Record<UserRoleError, string> = {
    multiple_environment_roles_not_supported: 'A member can only hold one environment role for now',
    unknown_environment: 'One or more environments do not exist in this team'
};

/** A role in a request body: an account-wide role, or environment roles that each list at least one environment. */
export const userRoleSchema = z.union([
    z.enum(globalRoles),
    z
        .array(
            z
                .object({
                    role: z.enum(environmentRoleNames),
                    environments: z.array(z.number().int().positive()).min(1).max(100)
                })
                .strict()
        )
        .min(1)
        .max(20)
]);

/** Whether this account may assign environment roles: they are rolled out behind a feature flag. */
export async function environmentRolesEnabled(account: { uuid: string }): Promise<boolean> {
    return await getFlags().hasEnvironmentRoles(account.uuid);
}

/** The same answer as a status for the dashboard, which shows the roles either way and explains why they are blocked. */
export async function getEnvironmentRolesAvailability(account: { uuid: string }): Promise<EnvironmentRolesAvailability> {
    return (await environmentRolesEnabled(account)) ? 'enabled' : 'not_available';
}

/**
 * Checks a role given to a member or invitation, and normalizes it for storage: each entry's environments sorted, without duplicates.
 * The dashboard assigns one environment role at a time, so more than one is refused for now.
 */
export async function resolveUserRole({
    accountId,
    role,
    alreadyHeld
}: {
    accountId: number;
    role: z.infer<typeof userRoleSchema>;
    /**
     * The member's current role. Environments it already lists are accepted even if they were deleted since:
     * a deleted environment's id never matches, and dropping it could empty the list.
     */
    alreadyHeld?: UserRole | null | undefined;
}): Promise<{ ok: true; role: UserRole } | { ok: false; error: UserRoleError }> {
    if (!Array.isArray(role)) {
        return { ok: true, role };
    }
    if (role.length > 1) {
        return { ok: false, error: 'multiple_environment_roles_not_supported' };
    }

    const environmentsRes = await environmentService.getEnvironmentsByAccountId(accountId);
    if (environmentsRes.isErr()) {
        throw environmentsRes.error;
    }
    const known = new Set(environmentsRes.value.map((env) => env.id));
    const held = new Set(alreadyHeld && hasEnvironmentRoles(alreadyHeld) ? alreadyHeld.flatMap((entry) => entry.environments) : []);

    const normalized = role.map((entry) => ({ role: entry.role, environments: [...new Set(entry.environments)].sort((a, b) => a - b) }));
    if (normalized.some((entry) => entry.environments.some((id) => !known.has(id) && !held.has(id)))) {
        return { ok: false, error: 'unknown_environment' };
    }
    // The schema requires at least one entry, each with at least one environment.
    return { ok: true, role: normalized as UserRole };
}
