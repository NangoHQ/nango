import type { Timestamps } from '../db.js';

export type Role =
    | 'administrator'
    | 'production_support'
    | 'development_full_access'
    // Apply only in the environments listed on the member.
    | 'environment_admin'
    | 'environment_reader'
    | 'environment_viewer';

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
    role: Role;
    /**
     * The environments an environment role applies in. Required for those roles: null or empty means no access.
     * Always null for other roles, which apply by production and non-production instead.
     */
    environment_ids: number[] | null;
}
