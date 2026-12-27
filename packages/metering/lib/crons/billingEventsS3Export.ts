import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import tracer from 'dd-trace';
import * as cron from 'node-cron';

import { getLocking } from '@nangohq/kvstore';
import { clickhouseClient } from '@nangohq/usage';
import { getLogger, metrics } from '@nangohq/utils';

import { envs } from '../env.js';

import type { Lock } from '@nangohq/kvstore';
import type { ClickHouseClient } from '@nangohq/usage';

const logger = getLogger('cron.billingEventsS3Export');
// Minute-of-the-hour to fire on (0–59). -1 disables the cron entirely.
// See CRON_BILLING_EVENTS_S3_HOURLY_EXPORT_MINUTE in packages/utils/lib/environment/parse.ts.
const cronMinute = envs.CRON_BILLING_EVENTS_S3_HOURLY_EXPORT_MINUTE;
const bucket = envs.BILLING_EVENTS_S3_BUCKET;
const region = envs.BILLING_EVENTS_S3_REGION;

const LOCK_KEY = 'lock:cron:billingEventsS3Export';
// Cron fires hourly; lock should expire well before the next tick.
const lockTtlMs = 30 * 60 * 1000;

// Single S3 client reused across cron ticks — `new S3Client()` doesn't open any
// connection eagerly so this is cheap at module load, and reusing the client lets
// the SDK pool TCP connections across runs.
const s3 = new S3Client({ region });

const DEFAULT_DATABASE = 'usage';
export interface MetricSpec {
    eventName:
        | 'proxy'
        | 'function_executions'
        | 'sync_executions'
        | 'tool_calls'
        | 'data_transfer'
        | 'sync_data_transfer'
        | 'webhook_forwards'
        | 'billable_actions'
        | 'monthly_active_records'
        | 'records'
        | 'billable_connections_v2';
    /**
     * SQL fragment that produces rows shaped:
     *   account_id, day, properties
     * for the chosen day, GROUPed BY (account_id, day). `properties` must be a
     * Map(String, Float64) so Orb billable metrics see numeric inputs (JSON
     * output for integer-valued Float64s renders without a trailing `.0`).
     */
    select: (day: string, database: string) => string;
}

// `count(events)` and `max(properties.X)` Orb aggregations are not supported by this
// pre-aggregated layout. See https://linear.app/nango/document/orb-billable-metrics-2e0859635bc1
export const METRICS: MetricSpec[] = [
    {
        eventName: 'proxy',
        select: (day, database) => `
            SELECT
                account_id, day,
                map('count', toFloat64(SUM(value))) AS properties
            FROM ${database}.daily_proxy
            WHERE day = toDate('${day}')
            GROUP BY account_id, day
        `
    },
    {
        eventName: 'function_executions',
        select: (day, database) => `
            SELECT
                account_id, day,
                map(
                    'count',                     toFloat64(SUM(value)),
                    'telemetry.durationMs',      toFloat64(SUM(duration_ms)),
                    'telemetry.durationSeconds', toFloat64(SUM(duration_seconds)),
                    'telemetry.customLogs',      toFloat64(SUM(custom_logs)),
                    'telemetry.compute',         toFloat64(SUM(compute_gbms))
                ) AS properties
            FROM ${database}.daily_function_executions_v2
            WHERE day = toDate('${day}')
            GROUP BY account_id, day
        `
    },
    {
        eventName: 'sync_executions',
        select: (day, database) => `
            SELECT
                account_id, day,
                map(
                    'count',                     toFloat64(SUM(value)),
                    'telemetry.durationMs',      toFloat64(SUM(duration_ms)),
                    'telemetry.durationSeconds', toFloat64(SUM(duration_seconds)),
                    'telemetry.customLogs',      toFloat64(SUM(custom_logs)),
                    'telemetry.compute',         toFloat64(SUM(compute_gbms))
                ) AS properties
            FROM ${database}.daily_function_executions_v2
            WHERE day = toDate('${day}')
              AND function_type IN ('sync', 'webhook')
            GROUP BY account_id, day
        `
    },
    {
        eventName: 'tool_calls',
        select: (day, database) => `
            SELECT
                account_id, day,
                map('count', toFloat64(SUM(value))) AS properties
            FROM (
                SELECT account_id, day, value
                FROM ${database}.daily_function_executions_v2
                WHERE day = toDate('${day}')
                  AND function_type IN ('action', 'function')
                UNION ALL
                SELECT account_id, day, value
                FROM ${database}.daily_tool_calls
                WHERE day = toDate('${day}')
            )
            GROUP BY account_id, day
        `
    },
    {
        eventName: 'webhook_forwards',
        select: (day, database) => `
            SELECT
                account_id, day,
                map('count', toFloat64(SUM(value))) AS properties
            FROM ${database}.daily_webhook_forwards
            WHERE day = toDate('${day}')
            GROUP BY account_id, day
        `
    },
    {
        eventName: 'billable_actions',
        select: (day, database) => `
            SELECT
                account_id, day,
                map('count', toFloat64(SUM(value))) AS properties
            FROM ${database}.daily_actions
            WHERE day = toDate('${day}')
            GROUP BY account_id, day
        `
    },
    {
        eventName: 'monthly_active_records',
        select: (day, database) => `
            SELECT
                account_id, day,
                map('count', toFloat64(SUM(value))) AS properties
            FROM ${database}.daily_mar
            WHERE day = toDate('${day}')
            GROUP BY account_id, day
        `
    },
    {
        eventName: 'records',
        // Reconstruct Orb's average(count) semantic from the typed-projection MV:
        // inner: SUM across all slices (env/integration/connection/model) per (account, day, batch_id)
        //        → per-firing account total. batch_id is one UUID per metering cron firing.
        // outer: AVG across batches per (account, day)
        //        → daily average count.
        select: (day, database) => `
            SELECT
                account_id, day,
                map('count', toFloat64(ROUND(AVG(batch_val)))) AS properties
            FROM (
                SELECT SUM(value) AS batch_val, account_id, day, batch_id
                FROM ${database}.daily_raw_records
                WHERE day = toDate('${day}')
                GROUP BY account_id, day, batch_id
            )
            GROUP BY account_id, day
        `
    },
    {
        eventName: 'billable_connections_v2',
        // Same sum-across-slices-per-batch then average-across-batches pattern as records.
        select: (day, database) => `
            SELECT
                account_id, day,
                map('count', toFloat64(ROUND(AVG(batch_val)))) AS properties
            FROM (
                SELECT SUM(value) AS batch_val, account_id, day, batch_id
                FROM ${database}.daily_raw_connections
                WHERE day = toDate('${day}')
                GROUP BY account_id, day, batch_id
            )
            GROUP BY account_id, day
        `
    },
    {
        eventName: 'data_transfer',
        // We only bill for egress traffic that can be labeled as DTO.
        // `count` here is the sum of all egressing bytes in the billable view;
        // the per-source properties break that total down into its individual contributors.
        select: (day, database) => `
            SELECT
                account_id, day,
                map(
                    'count',                       toFloat64(SUM(egressed_bytes)),
                    'server.get_/records',         toFloat64(SUMIf(egressed_bytes, source = 'server.get_/records')),
                    'server.get_/proxy',           toFloat64(SUMIf(egressed_bytes, source = 'server.get_/proxy')),
                    'server.post_/proxy',          toFloat64(SUMIf(egressed_bytes, source = 'server.post_/proxy')),
                    'server.patch_/proxy',         toFloat64(SUMIf(egressed_bytes, source = 'server.patch_/proxy')),
                    'server.put_/proxy',           toFloat64(SUMIf(egressed_bytes, source = 'server.put_/proxy')),
                    'server.delete_/proxy',        toFloat64(SUMIf(egressed_bytes, source = 'server.delete_/proxy')),
                    'server.unknown_/proxy',       toFloat64(SUMIf(egressed_bytes, source = 'server.unknown_/proxy')),
                    'server.proxy',                toFloat64(SUMIf(egressed_bytes, source = 'server.proxy')),
                    'server.webhook_forward',      toFloat64(SUMIf(egressed_bytes, source = 'server.webhook_forward')),
                    'runner.proxy',                toFloat64(SUMIf(egressed_bytes, source = 'runner.proxy')),
                    'runner.uncontrolled_fetch',   toFloat64(SUMIf(egressed_bytes, source = 'runner.uncontrolled_fetch')),
                    'runner.persist_customer_logs', toFloat64(SUMIf(egressed_bytes, source = 'runner.persist_customer_logs')),
                    'runner.persist_records',      toFloat64(SUMIf(egressed_bytes, source = 'runner.persist_records'))
                ) AS properties
            FROM ${database}.daily_billable_data_transfer
            WHERE day = toDate('${day}')
            GROUP BY account_id, day
        `
    },
    {
        eventName: 'sync_data_transfer',
        select: (day, database) => `
            SELECT
                account_id, day,
                map(
                    'count',                        toFloat64(SUM(egressed_bytes)),
                    'server.get_/records',          toFloat64(SUMIf(egressed_bytes, source = 'server.get_/records')),
                    'runner.proxy',                 toFloat64(SUMIf(egressed_bytes, source = 'runner.proxy')),
                    'runner.uncontrolled_fetch',    toFloat64(SUMIf(egressed_bytes, source = 'runner.uncontrolled_fetch')),
                    'runner.persist_customer_logs', toFloat64(SUMIf(egressed_bytes, source = 'runner.persist_customer_logs')),
                    'runner.persist_records',       toFloat64(SUMIf(egressed_bytes, source = 'runner.persist_records'))
                ) AS properties
            FROM ${database}.daily_billable_data_transfer
            WHERE day = toDate('${day}')
              AND (is_sync_traffic OR source = 'server.get_/records')
            GROUP BY account_id, day
        `
    }
];

export function billingEventsS3ExportCron(): void {
    if (cronMinute < 0) {
        logger.info(`Skipping (CRON_BILLING_EVENTS_S3_HOURLY_EXPORT_MINUTE=${cronMinute})`);
        return;
    }
    if (!bucket) {
        logger.warning(`Skipping (BILLING_EVENTS_S3_BUCKET not set)`);
        return;
    }
    if (!envs.CLICKHOUSE_URL) {
        logger.warning(`Skipping (CLICKHOUSE_URL not set)`);
        return;
    }

    // Hourly cron at minute `cronMinute` of every hour.
    cron.schedule(`${cronMinute} * * * *`, () => {
        exec().catch((err: unknown) => {
            logger.error('Cron tick failed unexpectedly', err);
        });
    });
}

export async function exec(): Promise<void> {
    await tracer.trace<Promise<void>>('nango.cron.billingEventsS3Export', async () => {
        logger.info(`Starting`);
        await withLock(async () => {
            if (!bucket) {
                logger.error(`BILLING_EVENTS_S3_BUCKET not set`);
                return;
            }
            const client = clickhouseClient();
            if (!client) {
                logger.error(`Clickhouse client not configured`);
                return;
            }
            const day = yesterdayUTC();
            let anyFailure = false;
            try {
                for (const metric of METRICS) {
                    const key = objectKey({ day, eventName: metric.eventName });
                    const start = process.hrtime.bigint();
                    // Tracks which step is in flight so a catch can tag the failure
                    // without us having to introspect the thrown error.
                    let step: 's3_check' | 'export' = 's3_check';
                    try {
                        if (await objectExists(key)) {
                            logger.info(`Skipping ${metric.eventName} for day=${day} (already in s3://${bucket}/${key})`);
                            continue;
                        }
                        step = 'export';
                        logger.info(`Exporting ${metric.eventName} for day=${day}`);
                        const writtenRows = await exportMetric({ client, s3, bucket, metric, day, key });
                        logger.info(`Exported ${metric.eventName} for day=${day} (rows=${writtenRows})`);
                        metrics.increment(metrics.Types.BILLING_USAGE_CLICKHOUSE_S3_EXPORT_FILE_RESULT, 1, {
                            metric: metric.eventName,
                            success: 'true'
                        });
                        metrics.increment(metrics.Types.BILLING_USAGE_CLICKHOUSE_S3_EXPORT_ROWS, writtenRows, {
                            metric: metric.eventName
                        });
                    } catch (err) {
                        // Per-metric catch so a single failure (e.g. CH timeout on
                        // a heavy table) does not abort the rest of the run.
                        anyFailure = true;
                        logger.error(`Failed to export ${metric.eventName} for day=${day} at step=${step}`, err);
                        metrics.increment(metrics.Types.BILLING_USAGE_CLICKHOUSE_S3_EXPORT_FILE_RESULT, 1, {
                            metric: metric.eventName,
                            success: 'false',
                            step
                        });
                    } finally {
                        metrics.distribution(metrics.Types.BILLING_USAGE_CLICKHOUSE_S3_EXPORT_DURATION_MS, Number(process.hrtime.bigint() - start) / 1e6, {
                            metric: metric.eventName
                        });
                    }
                }
                logger.info(`✅ done`);
            } finally {
                // One emit per cron tick so a monitor like
                // `sum:...run.result{success:false}.as_count() > 3` over a 3h
                // window reliably counts consecutive failed runs (cron is hourly).
                // A run is failed if any single metric failed — already-uploaded
                // skips count as success because that's the self-heal succeeding.
                metrics.increment(metrics.Types.BILLING_USAGE_CLICKHOUSE_S3_EXPORT_RUN_RESULT, 1, {
                    success: anyFailure ? 'false' : 'true'
                });
                await client.close();
            }
        });
    });
}

async function objectExists(key: string): Promise<boolean> {
    try {
        await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
    } catch (err) {
        const status = (err as { $metadata?: { httpStatusCode?: number }; name?: string }).$metadata?.httpStatusCode;
        if (status === 404 || (err as Error).name === 'NotFound') {
            return false;
        }
        throw err;
    }
}

async function withLock(fn: () => Promise<void>): Promise<void> {
    const locking = await getLocking();
    let lock: Lock;
    try {
        lock = await locking.acquire(LOCK_KEY, lockTtlMs);
    } catch {
        logger.info(`Could not acquire lock, skipping`);
        return;
    }
    logger.info(`Lock acquired`);
    try {
        await fn();
    } finally {
        try {
            await locking.release(lock);
        } catch (err) {
            logger.error('Error releasing lock', { lock: lock.key, error: err });
        }
    }
}

export async function exportMetric({
    client,
    s3,
    bucket,
    metric,
    day,
    key,
    database = DEFAULT_DATABASE
}: {
    client: ClickHouseClient;
    s3: Pick<S3Client, 'send'>;
    bucket: string;
    metric: MetricSpec;
    day: string;
    key: string;
    database?: string;
}): Promise<number> {
    const result = await client.query({ query: metricRowsSql({ metric, day, database }), format: 'JSONEachRow' });
    const body = await result.text();
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body }));
    return body.split('\n').length - 1;
}

export function metricRowsSql({ metric, day, database = DEFAULT_DATABASE }: { metric: MetricSpec; day: string; database?: string }): string {
    return `
        SELECT
            concat('${metric.eventName}:', toString(account_id), ':', toString(day)) AS idempotency_key,
            '${metric.eventName}' AS event_name,
            toString(account_id) AS external_customer_id,
            -- End-of-day so the timestamp falls within Orb's account grace period at
            -- ingestion time (cron runs the day after, so 00:00:00 of D is older than
            -- the typical 24h grace and gets rejected with "must be later than ...").
            -- The day bucket is still D for billing purposes.
            concat(toString(day), 'T23:59:59.999Z') AS timestamp,
            properties
        FROM (${metric.select(day, database)})
    `;
}

function objectKey({ day, eventName }: { day: string; eventName: string }): string {
    const dayCompact = day.replace(/-/g, '');
    return `${dayCompact}/${eventName}.jsonl`;
}

function yesterdayUTC(): string {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10); // YYYY-MM-DD
}
