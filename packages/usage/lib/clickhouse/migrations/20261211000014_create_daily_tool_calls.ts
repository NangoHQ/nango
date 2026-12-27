export const sql = [
    `
    CREATE TABLE IF NOT EXISTS {database:Identifier}.daily_tool_calls
    (
        day              Date,
        account_id       Int64,
        environment_id   Int64,
        integration_id   LowCardinality(String),
        tool_name        LowCardinality(String),
        value            Int64
    )
    ENGINE = SummingMergeTree()
    PARTITION BY toYYYYMM(day)
    ORDER BY (account_id, day, environment_id, integration_id, tool_name)
    TTL day + INTERVAL 24 MONTH
    `,
    `
    CREATE MATERIALIZED VIEW IF NOT EXISTS {database:Identifier}.daily_tool_calls_mv
    TO {database:Identifier}.daily_tool_calls AS
    SELECT
        toDate(ts)                          AS day,
        account_id,
        attributes.environmentId::Int64     AS environment_id,
        attributes.integrationId::String    AS integration_id,
        attributes.toolName::String         AS tool_name,
        sum(value)                          AS value
    FROM {database:Identifier}.raw_events
    WHERE type = 'usage.tool_calls'
    GROUP BY day, account_id, environment_id, integration_id, tool_name
    `
];
