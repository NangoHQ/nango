exports.config = { transaction: true };

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.raw(`ALTER TABLE customer_keys ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP WITH TIME ZONE`);
};

exports.down = async function () {};
