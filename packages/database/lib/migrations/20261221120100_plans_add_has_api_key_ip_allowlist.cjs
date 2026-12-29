exports.config = { transaction: true };

/** @param {import('knex').Knex} knex */
exports.up = async function (knex) {
    await knex.raw(`ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "has_api_key_ip_allowlist" bool NOT NULL DEFAULT false`);
    await knex.raw(`
        UPDATE "plans"
        SET "has_api_key_ip_allowlist" = true
        WHERE "name" IN ('growth', 'growth-v2', 'enterprise', 'enterprise-cloud-hosted', 'free-uncapped', 'startup-deal')
            OR "has_growth_features" = true
    `);
};

exports.down = async function () {};
