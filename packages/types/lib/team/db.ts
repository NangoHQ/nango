import type { SignupAdvertising } from '../account/signupAdvertising.js';
import type { Timestamps } from '../db.js';

export interface DBTeam extends Timestamps {
    id: number;
    name: string;
    uuid: string;
    found_us: string | null;
    has_baa: boolean;
    /** Consented ad click captured at signup, used to attribute later conversions. Null when there was none. */
    signup_advertising?: SignupAdvertising | null;
}
