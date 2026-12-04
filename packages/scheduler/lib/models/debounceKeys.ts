import { Err, Ok, stringifyError } from '@nangohq/utils';

import type { Result } from '@nangohq/utils';
import type knex from 'knex';

export const DEBOUNCE_KEYS_TABLE = 'debounce_keys';
const HARD_DELETE_BATCH_SIZE = 1000;
// A key is kept for a while after its TTL so that a claim on an expired key does not find the row deleted between its insert and its locked read.
const HARD_DELETE_GRACE_PERIOD = '15 minutes';

export interface DBDebounceKey {
    readonly key: string;
    task_id: string;
    fingerprint: string | null;
    expires_at: Date;
}

export async function hardDeleteExpired(db: knex.Knex): Promise<Result<number>> {
    try {
        // The expiry is checked again on the row being deleted because a claim can renew a key after the subquery selected it.
        const deleted = await db
            .from<DBDebounceKey>(DEBOUNCE_KEYS_TABLE)
            .where(
                'key',
                '=',
                db.raw(`ANY(ARRAY(
                    SELECT key
                    FROM ${DEBOUNCE_KEYS_TABLE}
                    WHERE expires_at < NOW() - INTERVAL '${HARD_DELETE_GRACE_PERIOD}'
                    ORDER BY expires_at ASC
                    LIMIT ${HARD_DELETE_BATCH_SIZE}
                  ))`)
            )
            .where('expires_at', '<', db.raw(`NOW() - INTERVAL '${HARD_DELETE_GRACE_PERIOD}'`))
            .del();
        return Ok(deleted);
    } catch (err) {
        return Err(new Error(`Error hard deleting expired debounce keys: ${stringifyError(err)}`));
    }
}
