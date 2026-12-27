exports.config = { transaction: false };

/**
 * Adds `environment_roles` beside `role`; exactly one is set. Checks are added NOT VALID, then validated. Re-runnable.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    for (const [table, constraint] of [
        ['_nango_users', 'check_users_role_or_environment_roles'],
        ['_nango_invited_users', 'check_invited_users_role_or_environment_roles']
    ]) {
        await knex.raw(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS environment_roles JSONB`);
        await knex.raw(`ALTER TABLE ${table} ALTER COLUMN role DROP NOT NULL`);
        await knex.raw(`
            ALTER TABLE ${table}
            DROP CONSTRAINT IF EXISTS ${constraint},
            ADD CONSTRAINT ${constraint} CHECK (
                CASE
                    WHEN environment_roles IS NULL THEN role IS NOT NULL
                    ELSE role IS NULL AND jsonb_typeof(environment_roles) = 'array' AND jsonb_array_length(environment_roles) > 0
                END
            ) NOT VALID
        `);
        await knex.raw(`ALTER TABLE ${table} VALIDATE CONSTRAINT ${constraint}`);
    }
};

exports.down = async function () {};
