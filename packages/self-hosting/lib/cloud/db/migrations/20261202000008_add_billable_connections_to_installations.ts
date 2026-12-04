import { INSTALLATIONS_TABLE } from '../schema.js';

import type { Knex } from 'knex';

export async function up(knex: Knex, schema: string): Promise<void> {
    await knex.raw(
        `ALTER TABLE ??.??
            ADD COLUMN IF NOT EXISTS billable_connections_tag TEXT,
            ADD COLUMN IF NOT EXISTS billable_connections_skip_tag TEXT
                CHECK (billable_connections_skip_tag IS NULL OR billable_connections_tag IS NOT NULL),
            ADD COLUMN IF NOT EXISTS billable_connections_skip_values TEXT[] NOT NULL DEFAULT '{}'
                CHECK ((billable_connections_skip_tag IS NULL) = (cardinality(billable_connections_skip_values) = 0))`,
        [schema, INSTALLATIONS_TABLE]
    );
}
