exports.config = { transaction: false };

/** @param {import('knex').Knex} knex */
exports.up = async function (knex) {
    await knex.raw(`
        ALTER TABLE _nango_environments
        ADD COLUMN IF NOT EXISTS proxy_base_url_override_enabled BOOLEAN NOT NULL DEFAULT true
    `);
};

exports.down = async function () {};
