exports.config = { transaction: true };

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.raw(`
        CREATE TABLE IF NOT EXISTS agent_signups (
            id                 SERIAL PRIMARY KEY,
            account_id         INTEGER NOT NULL UNIQUE REFERENCES _nango_accounts(id) ON DELETE CASCADE,
            customer_key_id    INTEGER REFERENCES customer_keys(id) ON DELETE SET NULL,
            agent_name         VARCHAR(255),
            claim_token_hash   VARCHAR(64) NOT NULL UNIQUE,
            expires_at         TIMESTAMPTZ NOT NULL,
            claimed_at         TIMESTAMPTZ,
            claimed_by_user_id INTEGER REFERENCES _nango_users(id) ON DELETE SET NULL,
            created_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
    `);
    await knex.raw(`CREATE INDEX IF NOT EXISTS agent_signups_customer_key_id_idx ON agent_signups (customer_key_id);`);
    await knex.raw(`CREATE INDEX IF NOT EXISTS agent_signups_claimed_by_user_id_idx ON agent_signups (claimed_by_user_id);`);
};

exports.down = async function () {};
