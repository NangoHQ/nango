/**
 * Plans that cost nothing: every plan with `basePrice: 0` in packages/shared/lib/services/plans/definitions.ts.
 * A unit test keeps this list and the runtime check (isPaidPlan) in sync.
 */
const FREE_PLAN_CODES = ['free', 'free-uncapped', 'startup-deal'];

/**
 * Marks accounts that already converted before conversion tracking shipped, so they never send a "first" conversion.
 * Idempotent: only fills markers that are still empty.
 *
 * - first_paid_plan_at: the account is on a paid plan now, or it is back on `free` after paying. A free account counts as
 *   having paid only with both `orb_subscribed_at` (set on any first move off `free`, never cleared) and a
 *   `stripe_customer_id` (created when a card is added, which every self-serve paid upgrade requires, never cleared).
 *   `orb_subscribed_at` alone is also set by free -> startup-deal, which is a free plan, so it isn't enough.
 * - first_integration_at: the account has ever created an integration, in any environment, deleted ones and Agent
 *   Playground ones included, the same rule the runtime uses.
 *
 * @param {import('knex').Knex} knex
 */
async function backfillConversionMarkers(knex) {
    await knex.raw(
        `
        UPDATE _nango_accounts a SET first_paid_plan_at = NOW()
        WHERE a.first_paid_plan_at IS NULL
          AND EXISTS (
              SELECT 1 FROM plans p
              WHERE p.account_id = a.id
                AND (
                    p.name <> ALL(?::text[])
                    OR (p.name = 'free' AND p.orb_subscribed_at IS NOT NULL AND p.stripe_customer_id IS NOT NULL)
                )
          )
        `,
        [FREE_PLAN_CODES]
    );
    await knex.raw(`
        UPDATE _nango_accounts a SET first_integration_at = NOW()
        WHERE a.first_integration_at IS NULL
          AND EXISTS (SELECT 1 FROM _nango_configs c JOIN _nango_environments e ON e.id = c.environment_id WHERE e.account_id = a.id)
    `);
}

module.exports = { FREE_PLAN_CODES, backfillConversionMarkers };
