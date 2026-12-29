import type { Timestamps } from '../db.js';

export interface DBAgentSignup extends Timestamps {
    id: number;
    account_id: number;
    customer_key_id: number | null;
    agent_name: string | null;
    claim_token_hash: string;
    expires_at: Date;
    claimed_at: Date | null;
    claimed_by_user_id: number | null;
}
