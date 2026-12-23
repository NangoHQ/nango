exports.config = { transaction: true };

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.raw(`
        CREATE TABLE IF NOT EXISTS webhook_deliveries (
            id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            event_uuid       UUID NOT NULL,
            event_type       TEXT NOT NULL,
            account_id       INTEGER NOT NULL REFERENCES _nango_accounts(id) ON DELETE CASCADE,
            environment_id   INTEGER NOT NULL REFERENCES _nango_environments(id) ON DELETE CASCADE,
            target           TEXT NOT NULL,
            payload          JSONB NOT NULL,
            event_context    JSONB,
            state            TEXT NOT NULL CONSTRAINT webhook_deliveries_state_check CHECK (state IN ('pending', 'waiting', 'sending')),
            attempts         INTEGER NOT NULL DEFAULT 0,
            last_status_code INTEGER,
            next_attempt_at  TIMESTAMPTZ NOT NULL,
            expires_at       TIMESTAMPTZ NOT NULL,
            created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
    `);
    await knex.raw(`CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_due ON webhook_deliveries (environment_id, next_attempt_at);`);
    await knex.raw(`CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_next_attempt_at ON webhook_deliveries (next_attempt_at);`);
    await knex.raw(`CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_account_id ON webhook_deliveries (account_id);`);
    await knex.raw(`CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_pending ON webhook_deliveries (environment_id) WHERE state = 'pending';`);
};

exports.down = async function () {};
