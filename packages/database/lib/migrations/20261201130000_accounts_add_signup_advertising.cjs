exports.config = { transaction: false };

const table = '_nango_accounts';

/**
 * The consented ad click captured at signup (the same SignupAdvertising payload `auth:account_create` already carries),
 * kept so a later conversion from the same account (first paid plan, first integration) can be attributed to that click.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.raw(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS signup_advertising JSONB`);
};

exports.down = async function () {};
