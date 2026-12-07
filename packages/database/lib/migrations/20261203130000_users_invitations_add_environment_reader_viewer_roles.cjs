exports.config = { transaction: false };

const roles = `('administrator', 'production_support', 'development_full_access', 'environment_admin', 'environment_reader', 'environment_viewer')`;

/**
 * Adds environment_reader and environment_viewer to the roles a user or invitation may hold.
 * The constraint is added NOT VALID and validated separately, so the check doesn't hold a lock while it scans the table.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    for (const [table, constraint] of [
        ['_nango_users', 'check_users_role'],
        ['_nango_invited_users', 'check_invited_users_role']
    ]) {
        // One statement, so the table is never without the check between the drop and the add.
        await knex.raw(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${constraint}, ADD CONSTRAINT ${constraint} CHECK (role IN ${roles}) NOT VALID`);
        await knex.raw(`ALTER TABLE ${table} VALIDATE CONSTRAINT ${constraint}`);
    }
};

exports.down = async function () {};
