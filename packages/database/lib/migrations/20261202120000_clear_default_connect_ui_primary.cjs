exports.config = { transaction: true };

/** @param {import('knex').Knex} knex */
exports.up = async function (knex) {
    await knex.raw(`
        UPDATE "connect_ui_settings"
        SET "theme" = json_build_object(
            'light', CASE WHEN upper("theme"->'light'->>'primary') = '#00B2E3' THEN '{}'::json ELSE "theme"->'light' END,
            'dark', CASE WHEN upper("theme"->'dark'->>'primary') = '#00B2E3' THEN '{}'::json ELSE "theme"->'dark' END
        )
        WHERE upper("theme"->'light'->>'primary') = '#00B2E3' OR upper("theme"->'dark'->>'primary') = '#00B2E3'
    `);
};

exports.down = async function () {};
