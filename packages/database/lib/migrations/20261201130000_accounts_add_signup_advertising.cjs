exports.config = { transaction: false };

const { backfillConversionMarkers } = require('../migration-helpers/backfillConversionMarkers.cjs');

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
    await backfillConversionMarkers(knex);
};

exports.down = async function () {};
