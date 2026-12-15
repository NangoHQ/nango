import * as z from 'zod';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { environmentService, getPlan } from '@nangohq/shared';
import { environmentRoleNames, Err, flagHasPlan, flags, globalRoles, Ok } from '@nangohq/utils';

import type { DBPlan, EnvironmentRole, EnvironmentRolesAvailability, UserRole } from '@nangohq/types';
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

/** A role in a request body: an account-wide role, or environment roles that each cover a group of environments or at least one specific one. */
export const userRoleSchema = z.union([
    z.enum(globalRoles),
    z
        .array(
            z
                .object({
                    role: z.enum(environmentRoleNames),
                    environments: z.union([z.enum(['all', 'production', 'non-production']), z.array(z.number().int().positive()).min(1).max(100)])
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

/**
 * Whether a member can take this role from an invitation now.
 * An invitation can outlive the flag being turned off for its team, so every path that accepts one checks again.
 */
export async function invitedRoleAllowed(role: UserRole, account: { uuid: string } | null): Promise<boolean> {
    if (!Array.isArray(role)) {
        return true;
    }
    return account !== null && (await environmentRolesEnabled(account));
}

export const environmentRolesDisabledError = { code: 'feature_disabled', message: 'Environment roles are not available for this team' } as const;

/** The same answer as a status for the dashboard, which shows the roles either way and explains why they are blocked. */
export async function getEnvironmentRolesAvailability(account: { uuid: string }): Promise<EnvironmentRolesAvailability> {
    return (await environmentRolesEnabled(account)) ? 'enabled' : 'not_available';
}

/**
 * Checks a role given to a member or invitation, and normalizes it for storage: specific environments sorted, without duplicates.
 * The dashboard assigns one environment role at a time, so more than one is refused for now.
 */
export async function resolveUserRole({
    accountId,
    role
}: {
    accountId: number;
    role: z.infer<typeof userRoleSchema>;
}): Promise<{ ok: true; role: UserRole } | { ok: false; error: UserRoleError }> {
    if (!Array.isArray(role)) {
        return { ok: true, role };
    }
    if (role.length > 1) {
        return { ok: false, error: 'multiple_environment_roles_not_supported' };
    }

    const normalized: EnvironmentRole[] = role.map((entry) => ({
        role: entry.role,
        environments: Array.isArray(entry.environments) ? [...new Set(entry.environments)].sort((a, b) => a - b) : entry.environments
    }));
    const ids = normalized.flatMap((entry) => (Array.isArray(entry.environments) ? entry.environments : []));
    if (ids.length > 0) {
        const environmentsRes = await environmentService.getEnvironmentsByAccountId(accountId);
        if (environmentsRes.isErr()) {
            throw environmentsRes.error;
        }
        const known = new Set(environmentsRes.value.map((env) => env.id));
        if (ids.some((id) => !known.has(id))) {
            return { ok: false, error: 'unknown_environment' };
        }
    }
    // The schema requires at least one entry.
    return { ok: true, role: normalized as UserRole };
}
