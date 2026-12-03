import type { Timestamps } from '../db.js';

export type Role = 'administrator' | 'environment_admin' | 'production_support' | 'development_full_access';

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
