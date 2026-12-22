exports.config = { transaction: false };

/** @param {import('knex').Knex} knex */
exports.up = async function (knex) {
    await knex.raw(`ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "can_use_custom_code" bool NOT NULL DEFAULT false`);
    // Suspended accounts are left out so that lifting a suspension doesn't bring custom code back with it.
    await knex.raw(`
        UPDATE "plans" AS p
        SET "can_use_custom_code" = true
        FROM "_nango_accounts" AS a
        WHERE a."id" = p."account_id" AND a."suspended_at" IS NULL
    `);
};

exports.down = async function () {};
