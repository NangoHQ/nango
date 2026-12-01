exports.config = { transaction: false };

const table = '_nango_accounts';

/**
 * - signup_advertising: the consented ad click captured at signup (the SignupAdvertising payload `auth:account_create`
 *   already carries), kept so the account's later conversions can be attributed to that click.
 * - first_paid_plan_at / first_integration_at: set once, atomically, the first time each conversion happens, so it is
 *   only ever sent once. Accounts that already converted before this migration are backfilled so they never re-fire.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.raw(`
        ALTER TABLE ${table}
            ADD COLUMN IF NOT EXISTS signup_advertising JSONB,
            ADD COLUMN IF NOT EXISTS first_paid_plan_at TIMESTAMP WITH TIME ZONE,
            ADD COLUMN IF NOT EXISTS first_integration_at TIMESTAMP WITH TIME ZONE
    `);
    await knex.raw(`
        UPDATE ${table} a SET first_paid_plan_at = NOW()
        WHERE first_paid_plan_at IS NULL
          AND EXISTS (SELECT 1 FROM plans p WHERE p.account_id = a.id AND p.name NOT IN ('free', 'free-uncapped'))
    `);
    await knex.raw(`
        UPDATE ${table} a SET first_integration_at = NOW()
        WHERE first_integration_at IS NULL
          AND EXISTS (SELECT 1 FROM _nango_configs c JOIN _nango_environments e ON e.id = c.environment_id WHERE e.account_id = a.id)
    `);
};

exports.down = async function () {};
