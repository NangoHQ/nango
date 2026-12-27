import { PutObjectCommand } from '@aws-sdk/client-s3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { Clickhouse, clickhouseClient, migrate } from '@nangohq/usage';

import { exportMetric, metricRowsSql, METRICS } from './billingEventsS3Export.js';

import type { MetricSpec } from './billingEventsS3Export.js';
import type { S3Client } from '@aws-sdk/client-s3';
import type { ClickhouseRawUsageEvent } from '@nangohq/usage';

const database = `billing_events_s3_export_test`;
const bucket = 'nango-billing-events-test';
const targetDay = '2026-05-06'; // events seeded here are what the export SQL should pick up
const otherDay = '2026-05-07'; // events seeded here must be excluded by WHERE day = ...
const EXPORT_SOURCE_PROPERTY_PATTERN = /'([^']+)',\s+toFloat64\(SUMIf\(egressed_bytes, source = '([^']+)'\)\)/g;
const BILLABLE_VIEW_SOURCE_TUPLE_PATTERN = /\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/g;

// ---------- fixture builders (declared first so per-metric fixture constants can reference them at module-load time) ----------

const baseAttributes = {
    environmentId: 1,
    environmentName: 'test',
    integrationId: 'test',
    connectionId: 'test'
};

// FixtureAttrs is intentionally permissive: ClickhouseRawUsageEventAttrs is a union
// and TS doesn't narrow object literals against union members the way we'd want for
// per-type fixture construction. The final ClickhouseRawUsageEvent shape is enforced
// per-branch inside `gen()`.
type FixtureAttrs = Record<string, unknown>;

function genN({
    n,
    day,
    type,
    accountId,
    attributes = {}
}: {
    n: number;
    day: string;
    type: ClickhouseRawUsageEvent['type'];
    accountId: number;
    attributes?: FixtureAttrs;
}): ClickhouseRawUsageEvent[] {
    return Array.from({ length: n }, () => gen({ day, type, accountId, attributes }));
}

function gen({
    day,
    type,
    accountId,
    value = 1,
    attributes = {}
}: {
    day: string;
    type: ClickhouseRawUsageEvent['type'];
    accountId: number;
    value?: number;
    attributes?: FixtureAttrs;
}): ClickhouseRawUsageEvent {
    const ts = new Date(`${day}T12:00:00.000Z`).getTime();
    const idempotency_key = Math.random().toString(36).slice(2);
    const built = ((): { type: ClickhouseRawUsageEvent['type']; attrs: Record<string, unknown> } => {
        switch (type) {
            case 'usage.proxy':
            case 'usage.webhook_forward':
                return { type, attrs: { success: true, ...baseAttributes, ...attributes } };
            case 'usage.function_executions':
                return {
                    type,
                    attrs: {
                        ...baseAttributes,
                        type: 'sync',
                        functionName: 'test',
                        success: true,
                        runtime: 'lambda',
                        telemetryBag: { durationMs: 1, customLogs: 1, proxyCalls: 1, memoryGb: 1 },
                        ...attributes
                    }
                };
            case 'usage.actions':
                return { type, attrs: { ...baseAttributes, actionName: 'test', ...attributes } };
            case 'usage.monthly_active_records':
                return { type, attrs: { ...baseAttributes, syncId: 'test', model: 'test', ...attributes } };
            case 'usage.records':
                return { type, attrs: { ...baseAttributes, model: 'test', syncId: 'test', ...attributes } };
            case 'usage.connections':
            case 'usage.data_transfer':
                return { type, attrs: { ...baseAttributes, ...attributes } };
            case 'usage.tool_calls':
                return { type, attrs: { ...baseAttributes, connectionId: '', toolName: 'nango_tool_search', ...attributes } };
            default:
                throw new Error(`unsupported event type ${type satisfies never}`);
        }
    })();
    return { ts, type: built.type, idempotency_key, account_id: accountId, value, attributes: built.attrs } as ClickhouseRawUsageEvent;
}

// ---------- per-metric fixtures ----------

const proxyFixtures: ClickhouseRawUsageEvent[] = [
    ...genN({ n: 5, day: targetDay, type: 'usage.proxy', accountId: 1 }),
    ...genN({ n: 7, day: targetDay, type: 'usage.proxy', accountId: 1 }),
    ...genN({ n: 2, day: targetDay, type: 'usage.proxy', accountId: 1, attributes: { environmentId: 2 } }),
    ...genN({ n: 3, day: targetDay, type: 'usage.proxy', accountId: 999 }),
    ...genN({ n: 100, day: otherDay, type: 'usage.proxy', accountId: 1 })
];

const functionExecutionsFixtures: ClickhouseRawUsageEvent[] = genN({
    n: 4,
    day: targetDay,
    type: 'usage.function_executions',
    accountId: 1,
    // Each event: durationMs=1200, customLogs=5, memoryGb=2 → compute_gbms = duration_ms × memoryGb = 2400.
    // Four events produce 8 started seconds, not ceil(4800 / 1000) = 5.
    attributes: { telemetryBag: { durationMs: 1200, customLogs: 5, proxyCalls: 1, memoryGb: 2 } }
});

// Seeded on their own day so they don't change the function_executions totals above.
// Shared by tool_calls and sync_executions:
//   account 1: 3 actions (1 failed) + 2 functions + 1 inline function → tool calls (6)
//              2 tool searches + 1 create connection → tool calls (3)
//              4 syncs + 1 webhook → sync executions (5)
//              1 on-event → neither
//   account 2: syncs only → sync executions (3), no tool calls row
//   account 3: 2 functions → counted (2)
//   account 4: 2 create connections only → counted (2)
const toolCallsDay = '2026-05-08';
const toolCallsFixtures: ClickhouseRawUsageEvent[] = [
    ...genN({ n: 2, day: toolCallsDay, type: 'usage.function_executions', accountId: 1, attributes: { type: 'action', functionName: 'createIssue' } }),
    ...genN({
        n: 1,
        day: toolCallsDay,
        type: 'usage.function_executions',
        accountId: 1,
        attributes: { type: 'action', functionName: 'createIssue', success: false }
    }),
    ...genN({ n: 2, day: toolCallsDay, type: 'usage.function_executions', accountId: 1, attributes: { type: 'function', functionName: 'listIssues' } }),
    ...genN({ n: 1, day: toolCallsDay, type: 'usage.function_executions', accountId: 1, attributes: { type: 'function', functionName: 'inline' } }),
    ...genN({ n: 4, day: toolCallsDay, type: 'usage.function_executions', accountId: 1, attributes: { type: 'sync' } }),
    ...genN({ n: 1, day: toolCallsDay, type: 'usage.function_executions', accountId: 1, attributes: { type: 'webhook' } }),
    ...genN({ n: 1, day: toolCallsDay, type: 'usage.function_executions', accountId: 1, attributes: { type: 'on-event' } }),
    ...genN({ n: 3, day: toolCallsDay, type: 'usage.function_executions', accountId: 2, attributes: { type: 'sync' } }),
    ...genN({ n: 2, day: toolCallsDay, type: 'usage.function_executions', accountId: 3, attributes: { type: 'function', functionName: 'listIssues' } }),
    ...genN({ n: 2, day: toolCallsDay, type: 'usage.tool_calls', accountId: 1, attributes: { integrationId: '' } }),
    ...genN({
        n: 1,
        day: toolCallsDay,
        type: 'usage.tool_calls',
        accountId: 1,
        attributes: { toolName: 'nango_create_connection' }
    }),
    ...genN({ n: 2, day: toolCallsDay, type: 'usage.tool_calls', accountId: 4, attributes: { toolName: 'nango_create_connection' } })
];

const webhookForwardsFixtures: ClickhouseRawUsageEvent[] = genN({ n: 8, day: targetDay, type: 'usage.webhook_forward', accountId: 1 });

const billableActionsFixtures: ClickhouseRawUsageEvent[] = genN({
    n: 2,
    day: targetDay,
    type: 'usage.actions',
    accountId: 1,
    attributes: { actionName: 'doThing' }
});

const marFixtures: ClickhouseRawUsageEvent[] = genN({
    n: 3,
    day: targetDay,
    type: 'usage.monthly_active_records',
    accountId: 1,
    attributes: { syncId: 's1', model: 'm1' }
});

// records: two batches, each with two slices (different integration_id).
// Per-batch sum: B1 = 100+200 = 300, B2 = 50+150 = 200.
// Cross-batch average: AVG(300, 200) = 250.
const recordsBatch1 = '00000000-0000-0000-0000-000000000001';
const recordsBatch2 = '00000000-0000-0000-0000-000000000002';
const recordsFixtures: ClickhouseRawUsageEvent[] = [
    gen({
        day: targetDay,
        type: 'usage.records',
        accountId: 1,
        value: 100,
        attributes: { integrationId: 'a', syncId: 's1', model: 'm1', batchId: recordsBatch1 }
    }),
    gen({
        day: targetDay,
        type: 'usage.records',
        accountId: 1,
        value: 200,
        attributes: { integrationId: 'b', syncId: 's1', model: 'm1', batchId: recordsBatch1 }
    }),
    gen({
        day: targetDay,
        type: 'usage.records',
        accountId: 1,
        value: 50,
        attributes: { integrationId: 'a', syncId: 's1', model: 'm1', batchId: recordsBatch2 }
    }),
    gen({
        day: targetDay,
        type: 'usage.records',
        accountId: 1,
        value: 150,
        attributes: { integrationId: 'b', syncId: 's1', model: 'm1', batchId: recordsBatch2 }
    })
];

// connections: same pattern. Per-batch sum: B1 = 10+20 = 30, B2 = 5+15 = 20.
// Cross-batch average: AVG(30, 20) = 25.
const connectionsBatch1 = '00000000-0000-0000-0000-000000000003';
const connectionsBatch2 = '00000000-0000-0000-0000-000000000004';
const connectionsFixtures: ClickhouseRawUsageEvent[] = [
    gen({ day: targetDay, type: 'usage.connections', accountId: 1, value: 10, attributes: { integrationId: 'a', batchId: connectionsBatch1 } }),
    gen({ day: targetDay, type: 'usage.connections', accountId: 1, value: 20, attributes: { integrationId: 'b', batchId: connectionsBatch1 } }),
    gen({ day: targetDay, type: 'usage.connections', accountId: 1, value: 5, attributes: { integrationId: 'a', batchId: connectionsBatch2 } }),
    gen({ day: targetDay, type: 'usage.connections', accountId: 1, value: 15, attributes: { integrationId: 'b', batchId: connectionsBatch2 } })
];

function data_transfer_gen({
    day,
    package: pkg,
    callsite,
    egressedBytes,
    ingressedBytes = 0,
    syncId
}: {
    day: string;
    package: string;
    callsite: string;
    egressedBytes: number;
    ingressedBytes?: number;
    syncId?: string;
}): ClickhouseRawUsageEvent {
    return gen({
        day,
        type: 'usage.data_transfer',
        accountId: 1,
        attributes: { package: pkg, callsite, egressedBytes, ingressedBytes, ...(syncId ? { syncId } : {}) }
    });
}

//   (runner, proxy)   egress=1000  → included
//   (server, proxy)   egress=500   → included
//   (server, webhook_forward) egress=250 → included
//   (runner, uncontrolled_fetch) egress=0, ingress=7777 → included pair but egress-only, contributes 0
//   (runner, persist_customer_logs) egress=125 → included
//   (runner, persist_records) egress=75 → included
//   (server, unlisted)  egress=9999 → excluded (not a billable pair)
//   (runner, proxy) on otherDay egress=100000 → excluded by WHERE day
// → count (total egress) = 1000+500+250+0+125+75 = 1950.
const dataTransferFixtures: ClickhouseRawUsageEvent[] = [
    data_transfer_gen({ day: targetDay, package: 'runner', callsite: 'proxy', egressedBytes: 1000 }),
    data_transfer_gen({ day: targetDay, package: 'server', callsite: 'proxy', egressedBytes: 500 }),
    data_transfer_gen({ day: targetDay, package: 'server', callsite: 'webhook_forward', egressedBytes: 250 }),
    data_transfer_gen({ day: targetDay, package: 'runner', callsite: 'uncontrolled_fetch', egressedBytes: 0, ingressedBytes: 7777 }),
    data_transfer_gen({ day: targetDay, package: 'runner', callsite: 'persist_customer_logs', egressedBytes: 125 }),
    data_transfer_gen({ day: targetDay, package: 'runner', callsite: 'persist_records', egressedBytes: 75 }),
    data_transfer_gen({ day: targetDay, package: 'server', callsite: 'unlisted', egressedBytes: 9999 }),
    data_transfer_gen({ day: otherDay, package: 'runner', callsite: 'proxy', egressedBytes: 100000 })
];

// Seeded on their own day so they don't change the data_transfer totals above.
//   sync (has syncId): runner proxy 1000 + persist_records 300 + persist_customer_logs 50 → included
//                      runner persist_system_logs 999 → excluded (not billable)
//   no syncId:         server get_/records 200 → included
//                      runner proxy 700 (an action) + server proxy 500 → excluded
// → count = 1000 + 300 + 50 + 200 = 1550.
const syncDataTransferDay = '2026-05-09';
const syncDataTransferFixtures: ClickhouseRawUsageEvent[] = [
    data_transfer_gen({ day: syncDataTransferDay, package: 'runner', callsite: 'proxy', egressedBytes: 1000, syncId: 'sync-1' }),
    data_transfer_gen({ day: syncDataTransferDay, package: 'runner', callsite: 'persist_records', egressedBytes: 300, syncId: 'sync-1' }),
    data_transfer_gen({ day: syncDataTransferDay, package: 'runner', callsite: 'persist_customer_logs', egressedBytes: 50, syncId: 'sync-2' }),
    data_transfer_gen({ day: syncDataTransferDay, package: 'runner', callsite: 'persist_system_logs', egressedBytes: 999, syncId: 'sync-1' }),
    data_transfer_gen({ day: syncDataTransferDay, package: 'server', callsite: 'get_/records', egressedBytes: 200 }),
    data_transfer_gen({ day: syncDataTransferDay, package: 'runner', callsite: 'proxy', egressedBytes: 700 }),
    data_transfer_gen({ day: syncDataTransferDay, package: 'server', callsite: 'proxy', egressedBytes: 500 })
];

// ---------- tests ----------

describe('billingEventsS3Export', () => {
    const clickhouse = new Clickhouse({ database });

    afterAll(async () => {
        await clickhouse.shutdown();
    });

    beforeAll(async () => {
        await resetDatabase();
        clickhouse.addRaw([
            ...proxyFixtures,
            ...functionExecutionsFixtures,
            ...toolCallsFixtures,
            ...webhookForwardsFixtures,
            ...billableActionsFixtures,
            ...marFixtures,
            ...recordsFixtures,
            ...connectionsFixtures,
            ...dataTransferFixtures,
            ...syncDataTransferFixtures
        ]);
        await clickhouse.flush();
    });

    // Counter (`SummingMergeTree(value)` source). Account 1 has 5+7 events in env=1 plus
    // 2 events in env=2 = 14 total — verifies aggregation collapses to (account, day),
    // not (account, env, day). Account 999 has 3 events. 100 events on otherDay are excluded.
    describe('proxy', () => {
        it('emits one row per (account, day) with summed counts', async () => {
            const { rows } = await runExport('proxy');

            expect(rows).toHaveLength(2);
            expect(rows).toContainEqual({
                idempotency_key: `proxy:1:${targetDay}`,
                event_name: 'proxy',
                external_customer_id: '1',
                timestamp: `${targetDay}T23:59:59.999Z`,
                properties: { count: 14 }
            });
            expect(rows).toContainEqual({
                idempotency_key: `proxy:999:${targetDay}`,
                event_name: 'proxy',
                external_customer_id: '999',
                timestamp: `${targetDay}T23:59:59.999Z`,
                properties: { count: 3 }
            });
        });
    });

    // Counter with extra telemetry properties. Account 1 has 4 events, each with
    // duration_ms=1200, custom_logs=5, memoryGb=2 → count=4, durationMs=4800,
    // durationSeconds=8, customLogs=20, compute=4*1200*2=9600.
    describe('function_executions', () => {
        it('carries count + telemetry properties', async () => {
            const { rows } = await runExport('function_executions');

            expect(rows).toHaveLength(1);
            expect(rows[0]!).toEqual({
                idempotency_key: `function_executions:1:${targetDay}`,
                event_name: 'function_executions',
                external_customer_id: '1',
                timestamp: `${targetDay}T23:59:59.999Z`,
                properties: {
                    count: 4,
                    'telemetry.durationMs': 4800,
                    'telemetry.durationSeconds': 8,
                    'telemetry.customLogs': 20,
                    'telemetry.compute': 9600
                }
            });
        });
    });

    describe('tool_calls', () => {
        it('counts action, function and meta tool runs per account, excluding other function types', async () => {
            const { rows } = await runExport('tool_calls', toolCallsDay);

            expect(rows).toHaveLength(3);
            expect(rows).toContainEqual({
                idempotency_key: `tool_calls:1:${toolCallsDay}`,
                event_name: 'tool_calls',
                external_customer_id: '1',
                timestamp: `${toolCallsDay}T23:59:59.999Z`,
                properties: { count: 9 }
            });
            expect(rows).toContainEqual({
                idempotency_key: `tool_calls:4:${toolCallsDay}`,
                event_name: 'tool_calls',
                external_customer_id: '4',
                timestamp: `${toolCallsDay}T23:59:59.999Z`,
                properties: { count: 2 }
            });
            expect(rows).toContainEqual({
                idempotency_key: `tool_calls:3:${toolCallsDay}`,
                event_name: 'tool_calls',
                external_customer_id: '3',
                timestamp: `${toolCallsDay}T23:59:59.999Z`,
                properties: { count: 2 }
            });
        });
    });

    // Counter with telemetry over syncs and webhook scripts. See toolCallsFixtures for the
    // breakdown; each event carries the default telemetry (1ms, 1 log, 1GB).
    describe('sync_executions', () => {
        it('counts sync and webhook runs per account, excluding other function types', async () => {
            const { rows } = await runExport('sync_executions', toolCallsDay);

            expect(rows).toHaveLength(2);
            expect(rows).toContainEqual({
                idempotency_key: `sync_executions:1:${toolCallsDay}`,
                event_name: 'sync_executions',
                external_customer_id: '1',
                timestamp: `${toolCallsDay}T23:59:59.999Z`,
                properties: {
                    count: 5,
                    'telemetry.durationMs': 5,
                    'telemetry.durationSeconds': 5,
                    'telemetry.customLogs': 5,
                    'telemetry.compute': 5
                }
            });
            expect(rows).toContainEqual({
                idempotency_key: `sync_executions:2:${toolCallsDay}`,
                event_name: 'sync_executions',
                external_customer_id: '2',
                timestamp: `${toolCallsDay}T23:59:59.999Z`,
                properties: {
                    count: 3,
                    'telemetry.durationMs': 3,
                    'telemetry.durationSeconds': 3,
                    'telemetry.customLogs': 3,
                    'telemetry.compute': 3
                }
            });
        });
    });

    // Counter. Account 1 has 8 events.
    describe('webhook_forwards', () => {
        it('emits summed counts', async () => {
            const { rows } = await runExport('webhook_forwards');
            expect(rows).toHaveLength(1);
            expect(rows[0]!.properties).toEqual({ count: 8 });
        });
    });

    // Counter. Account 1 has 2 events.
    describe('billable_actions', () => {
        it('emits summed counts', async () => {
            const { rows } = await runExport('billable_actions');
            expect(rows).toHaveLength(1);
            expect(rows[0]!.properties).toEqual({ count: 2 });
        });
    });

    // Counter. Account 1 has 3 events.
    describe('monthly_active_records', () => {
        it('emits summed counts', async () => {
            const { rows } = await runExport('monthly_active_records');
            expect(rows).toHaveLength(1);
            expect(rows[0]!.properties).toEqual({ count: 3 });
        });
    });

    // Typed projection (`daily_raw_records`). Two batches × two slices each:
    //   B1: integration a=100 + b=200 → batch_val=300
    //   B2: integration a=50  + b=150 → batch_val=200
    // → AVG(300, 200) = 250. Matches Orb's average(count) semantic.
    describe('records', () => {
        it('emits sum-across-slices-per-batch then average-across-batches', async () => {
            const { rows } = await runExport('records');
            expect(rows).toHaveLength(1);
            expect(rows[0]!.properties).toEqual({ count: 250 });
        });
    });

    // Same pattern from `daily_raw_connections`:
    //   B1: a=10 + b=20 → batch_val=30
    //   B2: a=5  + b=15 → batch_val=20
    // → AVG(30, 20) = 25.
    describe('billable_connections_v2', () => {
        it('emits sum-across-slices-per-batch then average-across-batches', async () => {
            const { rows } = await runExport('billable_connections_v2');
            expect(rows).toHaveLength(1);
            expect(rows[0]!.properties).toEqual({ count: 25 });
        });
    });

    // Egress-only, restricted to billable (package, callsite) pairs. `count` is the
    // total egress across included pairs; each pair also gets its own property.
    // (server, unlisted)=9999 is excluded; (runner, uncontrolled_fetch) is egress-0
    // so contributes 0; otherDay row is excluded by WHERE day.
    describe('data_transfer', () => {
        it('sums egressed_bytes over billable pairs with per-pair breakdown', async () => {
            const { rows } = await runExport('data_transfer');
            expect(rows).toHaveLength(1);
            expect(rows[0]!.properties).toEqual({
                count: 1950,
                'server.get_/records': 0,
                'runner.proxy': 1000,
                'server.get_/proxy': 0,
                'server.proxy': 500,
                'server.post_/proxy': 0,
                'runner.uncontrolled_fetch': 0,
                'runner.persist_customer_logs': 125,
                'runner.persist_records': 75,
                'server.patch_/proxy': 0,
                'server.put_/proxy': 0,
                'server.delete_/proxy': 0,
                'server.unknown_/proxy': 0,
                'server.webhook_forward': 250
            });
        });

        it('keeps per-source export properties in sync with the billable view', async () => {
            const viewSources = await getBillableDataTransferViewSources();
            const metric = METRICS.find((metric) => metric.eventName === 'data_transfer');
            if (!metric) throw new Error('data_transfer metric missing');

            const exportSourceProperties = [...metric.select(targetDay, database).matchAll(EXPORT_SOURCE_PROPERTY_PATTERN)].map(([, property, source]) => {
                if (!property || !source) throw new Error('invalid data-transfer source property');
                return { property, source };
            });

            expect(exportSourceProperties).not.toEqual([]);
            expect(exportSourceProperties.every(({ property, source }) => property === source)).toBe(true);
            const compareSources = (left: string, right: string) => left.localeCompare(right);
            const sortedExportSources = [...new Set(exportSourceProperties.map(({ source }) => source))].sort(compareSources);
            const sortedBillableViewSources = [...new Set(viewSources)].sort(compareSources);
            expect(sortedExportSources).toEqual(sortedBillableViewSources);
        });
    });

    // Billable egress from syncs plus GET records. See syncDataTransferFixtures for the breakdown.
    describe('sync_data_transfer', () => {
        it('sums egress from syncs and GET records, with per-source breakdown', async () => {
            const { rows } = await runExport('sync_data_transfer', syncDataTransferDay);
            expect(rows).toHaveLength(1);
            expect(rows[0]?.properties).toEqual({
                count: 1550,
                'server.get_/records': 200,
                'runner.proxy': 1000,
                'runner.uncontrolled_fetch': 0,
                'runner.persist_customer_logs': 50,
                'runner.persist_records': 300
            });
        });

        it('flags traffic with a syncId as sync traffic', async () => {
            const c = clickhouseClient();
            if (!c) throw new Error('CLICKHOUSE_URL not set');
            try {
                const result = await c.query({
                    query: `
                        SELECT concat(package, '.', callsite) AS source, is_sync_traffic, SUM(egressed_bytes) AS egressed_bytes
                        FROM ${database}.daily_data_transfer
                        WHERE day = {day:Date}
                        GROUP BY source, is_sync_traffic
                        ORDER BY source, is_sync_traffic
                    `,
                    query_params: { day: syncDataTransferDay },
                    format: 'JSONEachRow'
                });
                expect(await result.json()).toEqual([
                    { source: 'runner.persist_customer_logs', is_sync_traffic: true, egressed_bytes: 50 },
                    { source: 'runner.persist_records', is_sync_traffic: true, egressed_bytes: 300 },
                    { source: 'runner.persist_system_logs', is_sync_traffic: true, egressed_bytes: 999 },
                    { source: 'runner.proxy', is_sync_traffic: false, egressed_bytes: 700 },
                    { source: 'runner.proxy', is_sync_traffic: true, egressed_bytes: 1000 },
                    { source: 'server.get_/records', is_sync_traffic: false, egressed_bytes: 200 },
                    { source: 'server.proxy', is_sync_traffic: false, egressed_bytes: 500 }
                ]);
            } finally {
                await c.close();
            }
        });

        it('leaves out traffic from before is_sync_traffic existed', async () => {
            const c = clickhouseClient();
            if (!c) throw new Error('CLICKHOUSE_URL not set');
            try {
                await c.insert({
                    table: `${database}.daily_data_transfer`,
                    values: [
                        {
                            day: '2030-02-01',
                            account_id: 1,
                            environment_id: 1,
                            integration_id: 'test',
                            connection_id: 'test',
                            package: 'runner',
                            callsite: 'proxy',
                            value: 1,
                            ingressed_bytes: 0,
                            egressed_bytes: 1000
                        }
                    ],
                    format: 'JSONEachRow'
                });
            } finally {
                await c.close();
            }

            const { rows } = await runExport('sync_data_transfer', '2030-02-01');
            expect(rows).toHaveLength(0);
        });
    });

    // Cross-cutting checks that exercise behaviour shared by every metric.
    it('derives idempotency_key and event_name from the metric spec', async () => {
        const { rows } = await runExport('proxy');
        expect(rows.find((r: { external_customer_id: string }) => r.external_customer_id === '1')).toMatchObject({
            idempotency_key: `proxy:1:${targetDay}`,
            event_name: 'proxy'
        });
    });

    it('excludes rows for other days via WHERE day = ...', async () => {
        const { rows, upload } = await runExport('proxy', '2030-01-01');
        expect(rows).toHaveLength(0);
        expect(upload.input.Body).toBe('');
    });

    it('uploads the JSONEachRow response untouched and reports the row count', async () => {
        const { rowCount, upload } = await runExport('proxy');

        expect(rowCount).toBe(2);
        expect(upload).toBeInstanceOf(PutObjectCommand);
        expect(upload.input).toMatchObject({ Bucket: bucket, Key: `20260506/proxy.jsonl` });
        expect(upload.input.Body).toBe(await queryText('proxy'));
        expect(upload.input.Body).toMatch(/\n$/);
    });
});

// ---------- shared infra ----------

async function resetDatabase(): Promise<void> {
    const c = clickhouseClient();
    if (!c) throw new Error('CLICKHOUSE_URL not set; integration tests require a running ClickHouse');
    try {
        await c.command({ query: `DROP DATABASE IF EXISTS ${database}` });
    } finally {
        await c.close();
    }
    await migrate({ database });
}

interface OrbRow {
    idempotency_key: string;
    event_name: string;
    external_customer_id: string;
    timestamp: string;
    properties: Record<string, number>;
}

function findMetric(eventName: string): MetricSpec {
    const metric = METRICS.find((m) => m.eventName === eventName);
    if (!metric) throw new Error(`metric ${eventName} not in METRICS`);
    return metric;
}

async function runExport(eventName: string, day = targetDay): Promise<{ rows: OrbRow[]; rowCount: number; upload: PutObjectCommand }> {
    const metric = findMetric(eventName);
    const send = vi.fn().mockResolvedValue({});
    const s3 = { send } as unknown as S3Client;
    const key = `${day.replace(/-/g, '')}/${eventName}.jsonl`;
    const c = clickhouseClient();
    if (!c) throw new Error('CLICKHOUSE_URL not set');
    try {
        const rowCount = await exportMetric({ client: c, s3, bucket, metric, day, key, database });
        expect(send).toHaveBeenCalledTimes(1);
        const upload = send.mock.calls[0]?.[0] as PutObjectCommand;
        const body = upload.input.Body as string;
        const rows =
            body === ''
                ? []
                : body
                      .trimEnd()
                      .split('\n')
                      .map((line) => JSON.parse(line) as OrbRow);
        return { rows, rowCount, upload };
    } finally {
        await c.close();
    }
}

async function queryText(eventName: string): Promise<string> {
    const c = clickhouseClient();
    if (!c) throw new Error('CLICKHOUSE_URL not set');
    try {
        const result = await c.query({ query: metricRowsSql({ metric: findMetric(eventName), day: targetDay, database }), format: 'JSONEachRow' });
        return await result.text();
    } finally {
        await c.close();
    }
}

async function getBillableDataTransferViewSources(): Promise<string[]> {
    const c = clickhouseClient();
    if (!c) throw new Error('CLICKHOUSE_URL not set');
    try {
        const result = await c.query({
            query: `
                SELECT create_table_query
                FROM system.tables
                WHERE database = {database:String}
                  AND name = 'daily_billable_data_transfer'
            `,
            query_params: { database },
            format: 'JSONEachRow'
        });
        const rows = await result.json<{ create_table_query: string }>();
        const viewDefinition = rows[0]?.create_table_query;
        if (!viewDefinition) throw new Error('daily_billable_data_transfer view missing');

        return [...viewDefinition.matchAll(BILLABLE_VIEW_SOURCE_TUPLE_PATTERN)].map(([, pkg, callsite]) => `${pkg}.${callsite}`);
    } finally {
        await c.close();
    }
}
