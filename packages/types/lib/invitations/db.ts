import type { Timestamps } from '../db.js';
import type { EnvironmentRole, GlobalRole } from '../user/db.js';

export interface DBInvitation extends Timestamps {
    id: number;
    name: string;
    email: string;
    account_id: number;
    invited_by: number;
    token: string;
    expires_at: Date;
    accepted: boolean;
    /** Exactly one of role and environment_roles is set. */
    role: GlobalRole | null;
    environment_roles: EnvironmentRole[] | null;
}
