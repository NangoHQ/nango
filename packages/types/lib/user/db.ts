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
    /** Environments the role applies in. Null means no limit. Never set for administrators. */
    environment_ids: number[] | null;
}
