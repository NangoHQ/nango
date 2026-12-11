import type { Timestamps } from '../db.js';

/** Roles that apply across the account, by production and non-production. */
export type GlobalRole = 'administrator' | 'production_support' | 'development_full_access';

/** Roles that apply only in the environments they list. */
export type EnvironmentRoleName = 'environment_admin' | 'environment_reader' | 'environment_viewer';

export type Role = GlobalRole | EnvironmentRoleName;

/** Every environment, or every production or non-production one, including environments created later. */
export type EnvironmentGroup = 'all' | 'production' | 'non-production';

/**
 * The environments an environment role covers: a group, or specific environments.
 * A list is never empty when assigned, but deleting an environment removes it from lists, and an empty list grants nothing.
 */
export type EnvironmentScope = EnvironmentGroup | number[];

export interface EnvironmentRole {
    role: EnvironmentRoleName;
    environments: EnvironmentScope;
}

/**
 * What a member or invitation may do: one account-wide role, or roles limited to environments.
 * The dashboard only assigns one environment role for now.
 */
export type UserRole = GlobalRole | EnvironmentRoles;

/** Environment roles as stored: at least one. */
export type EnvironmentRoles = [EnvironmentRole, ...EnvironmentRole[]];

/** A role the API accepts today: an account-wide role, or exactly one environment role. */
export type AssignableUserRole = GlobalRole | [EnvironmentRole];

export interface DBUser extends Timestamps {
    id: number;
    email: string;
    name: string;
    hashed_password: string;
    salt: string;
    account_id: number;
    reset_password_token: string | null;
    suspended: boolean;
    suspended_at: Date;
    email_verified: boolean;
    email_verification_token: string | null;
    email_verification_token_expires_at: Date | null;
    uuid: string;
    getting_started_closed: boolean;
    account_discovery_pending: boolean;
    account_invitation_requested_at: Date | null;
    /** Exactly one of role and environment_roles is set. Read them together with `userRoleFromColumns` from `@nangohq/authz`. */
    role: GlobalRole | null;
    environment_roles: EnvironmentRole[] | null;
}
