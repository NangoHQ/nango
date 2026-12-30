exports.config = { transaction: true };

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.raw(`
        ALTER TABLE plans
        ADD COLUMN IF NOT EXISTS tool_calls_max INTEGER,
        ADD COLUMN IF NOT EXISTS sync_duration_seconds_max INTEGER,
        ADD COLUMN IF NOT EXISTS sync_data_transfer_max BIGINT
    `);
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function () {};
