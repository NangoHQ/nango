export const sql = [
    `
    ALTER TABLE {database:Identifier}.daily_data_transfer
        ADD COLUMN IF NOT EXISTS is_sync_traffic Bool,
        MODIFY ORDER BY (account_id, day, environment_id, integration_id, connection_id, package, callsite, is_sync_traffic)
    `
];
