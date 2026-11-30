import { INSTALLATIONS_TABLE } from '../schema.js';

import type { Knex } from 'knex';

export async function up(knex: Knex, schema: string): Promise<void> {
    await knex.raw(`ALTER TABLE ??.?? ADD COLUMN IF NOT EXISTS managed_version TEXT`, [schema, INSTALLATIONS_TABLE]);
}
