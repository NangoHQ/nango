import type { SignupAdvertising } from '../account/signupAdvertising.js';
import type { Timestamps } from '../db.js';

export interface DBTeam extends Timestamps {
    id: number;
    name: string;
    uuid: string;
    found_us: string | null;
    has_baa: boolean;
    /** Consented ad click captured at signup, used to attribute later conversions. Null when there was none. Internal only. */
    signup_advertising?: SignupAdvertising | null;
    /** When the account first moved to a paid plan. Claimed once, so the conversion is only ever sent once. Internal only. */
    first_paid_plan_at?: Date | null;
    /** When the account created its first integration. Claimed once, like first_paid_plan_at. Internal only. */
    first_integration_at?: Date | null;
    suspended_at?: Date | null;
    suspended_reason?: string | null;
}

/** Account columns that stay on the server and never reach the API. */
export type DBTeamInternalKeys = 'has_baa' | 'signup_advertising' | 'first_paid_plan_at' | 'first_integration_at' | 'suspended_at' | 'suspended_reason';
