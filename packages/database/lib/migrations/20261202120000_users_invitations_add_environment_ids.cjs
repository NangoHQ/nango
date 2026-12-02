exports.config = { transaction: false };

/**
 * environment_ids: the environments a non-admin role applies in. NULL means every environment the role reaches.
 * An array rather than a join table: a deleted environment's id simply never matches again.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.raw(`ALTER TABLE _nango_users ADD COLUMN IF NOT EXISTS environment_ids INTEGER[]`);
    await knex.raw(`ALTER TABLE _nango_invited_users ADD COLUMN IF NOT EXISTS environment_ids INTEGER[]`);
};

exports.down = async function () {};
