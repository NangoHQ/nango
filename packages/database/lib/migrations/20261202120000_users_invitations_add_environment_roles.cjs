exports.config = { transaction: false };

/**
 * A member or invitation holds either one account-wide role, in `role`, or roles limited to environments, in `environment_roles`:
 * a non-empty JSON array of `{ role, environments }`. Exactly one of the two is set.
 * `role` keeps its check, which only allows the account-wide roles. The checks are added NOT VALID and validated separately,
 * so they don't hold a lock while they scan the table. Every step can be run again, so a failed run can be retried.
 * A JSON array rather than a join table: deleting an environment removes its id from these arrays.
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
