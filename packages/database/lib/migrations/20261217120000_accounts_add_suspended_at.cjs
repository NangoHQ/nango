exports.config = { transaction: true };

/** @param {import('knex').Knex} knex */
exports.up = async function (knex) {
    await knex.raw(`
        ALTER TABLE "_nango_accounts"
            ADD COLUMN IF NOT EXISTS "suspended_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN IF NOT EXISTS "suspended_reason" TEXT
    `);
};

exports.down = async function () {};
