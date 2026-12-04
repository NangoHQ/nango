import { DEBOUNCE_KEYS_TABLE } from '../../models/debounceKeys.js';

import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
    await knex.raw(`
        CREATE TABLE IF NOT EXISTS ${DEBOUNCE_KEYS_TABLE} (
            key        TEXT PRIMARY KEY,
            task_id    UUID NOT NULL,
            fingerprint TEXT,
            expires_at TIMESTAMPTZ NOT NULL
        )
    `);
    await knex.raw(`CREATE INDEX IF NOT EXISTS idx_debounce_keys_expires_at ON ${DEBOUNCE_KEYS_TABLE} (expires_at)`);
}

export async function down(): Promise<void> {}
