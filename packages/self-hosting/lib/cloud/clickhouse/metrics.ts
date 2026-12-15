import tracer from 'dd-trace';

import { Err, metrics, Ok } from '@nangohq/utils';

import { METRICS_TABLE } from './clickhouse.js';

import type { ClickHouseClient } from '@clickhouse/client';
import type { Result } from '@nangohq/utils';

export interface InstallationMetricRow {
    ts: Date;
    metric: string;
    /** The attributes as the installation stores them, canonical JSON; equal rows must be byte-equal to deduplicate. */
    attributes: string;
    value: number;
}

export async function insertMetricsBatch(
    client: ClickHouseClient,
    { installationId, rows, target = 'primary' }: { installationId: string; rows: InstallationMetricRow[]; target?: 'primary' | 'mirror' }
): Promise<Result<void>> {
    if (rows.length === 0) {
        return Ok(undefined);
    }
    return await tracer.trace('nango.self_hosting.clickhouse.insert', async (span) => {
        span?.addTags({ 'nango.installationId': installationId, rows: rows.length, target });
        try {
            await client.insert({
                table: METRICS_TABLE,
                format: 'JSONEachRow',
                values: rows.map((row) => ({
                    installation_id: installationId,
                    ts: row.ts.getTime(),
                    metric: row.metric,
                    attributes: row.attributes,
                    value: row.value
                }))
            });
            metrics.distribution(metrics.Types.SELF_HOSTING_CLICKHOUSE_INSERT_ROWS, rows.length, { target });
            metrics.increment(metrics.Types.SELF_HOSTING_CLICKHOUSE_INSERT_RESULT, rows.length, { target, success: 'true' });
            return Ok(undefined);
        } catch (err) {
            span?.setTag('error', err);
            metrics.increment(metrics.Types.SELF_HOSTING_CLICKHOUSE_INSERT_RESULT, rows.length, { target, success: 'false' });
            return Err(err);
        }
    });
}
