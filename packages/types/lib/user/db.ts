import type { Timestamps } from '../db.js';

export type GlobalRole = 'administrator' | 'production_support' | 'development_full_access';

export type EnvironmentRoleName = 'environment_admin' | 'environment_reader' | 'environment_viewer';

export type Role = GlobalRole | EnvironmentRoleName;

/** Groups include environments created later. */
export type EnvironmentGroup = 'all' | 'production' | 'non-production';

/** A group, or specific environment ids. An empty list grants nothing. */
export type EnvironmentScope = EnvironmentGroup | number[];

export interface EnvironmentRole {
    role: EnvironmentRoleName;
    environments: EnvironmentScope;
}

/** A global role, or environment roles. */
export type UserRole = GlobalRole | EnvironmentRoles;

export type EnvironmentRoles = [EnvironmentRole, ...EnvironmentRole[]];

/** What the API accepts today: at most one environment role. */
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
    account_discovery_pending: boolean;
    account_invitation_requested_at: Date | null;
    /** Exactly one of role and environment_roles is set; read them with `userRoleFromColumns`. */
    role: GlobalRole | null;
    environment_roles: EnvironmentRole[] | null;
}
