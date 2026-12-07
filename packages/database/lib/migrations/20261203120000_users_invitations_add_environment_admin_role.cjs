exports.config = { transaction: false };

const roles = `('administrator', 'environment_admin', 'production_support', 'development_full_access')`;

/**
 * Adds environment_admin to the roles a user or invitation may hold.
 * The new constraint is added NOT VALID and validated separately, so the check doesn't hold a lock while it scans the table.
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
