export const sql = [
    `
    ALTER TABLE {database:Identifier}.daily_data_transfer_mv MODIFY QUERY
    SELECT
        toDate(ts)                             AS day,
        account_id,
        attributes.environmentId::Int64        AS environment_id,
        attributes.integrationId::String       AS integration_id,
        attributes.connectionId::String        AS connection_id,
        attributes.package::String             AS package,
        attributes.callsite::String            AS callsite,
        attributes.syncId::Nullable(String) IS NOT NULL AS is_sync_traffic,
        sum(value)                             AS value,
        sum(attributes.ingressedBytes::UInt64) AS ingressed_bytes,
        sum(attributes.egressedBytes::UInt64)  AS egressed_bytes
    FROM {database:Identifier}.raw_events
    WHERE type = 'usage.data_transfer'
    GROUP BY day, account_id, environment_id, integration_id, connection_id, package, callsite, is_sync_traffic
    `
];
