import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { Clickhouse } from './clickhouse.js';
import { clickhouseClient } from './config.js';
import { migrate } from './migrate.js';

import type { ClickhouseRawUsageEvent } from './clickhouse.js';

const database = 'usage_mirror_primary_test';
const mirrorDatabase = 'usage_mirror_test';
// The client lets the URL's path name the database, which puts the mirror in its own database on the same server.
const mirrorUrl = `${process.env['CLICKHOUSE_URL']}/${mirrorDatabase}`;

const accountId = 1;
const day = new Date();
day.setUTCHours(12, 0, 0, 0);

const event = (): ClickhouseRawUsageEvent => ({
    ts: day.getTime(),
    idempotency_key: randomUUID(),
    type: 'usage.proxy',
    value: 1,
    account_id: accountId,
    attributes: { success: true, environmentId: 1, integrationId: 'test', connectionId: 'test' }
});

async function rows(db: string): Promise<number> {
    const admin = clickhouseClient()!;
    try {
        const res = await admin.query({ query: `SELECT count() AS n FROM ${db}.raw_events`, format: 'JSONEachRow' });
        const [row] = await res.json<{ n: string }>();
        return Number(row!.n);
    } finally {
        await admin.close();
    }
}

describe('Clickhouse mirror', () => {
    const clickhouse = new Clickhouse({ database, mirrorUrl });

    beforeAll(async () => {
        const admin = clickhouseClient()!;
        await admin.command({ query: `DROP DATABASE IF EXISTS ${database}` });
        await admin.command({ query: `DROP DATABASE IF EXISTS ${mirrorDatabase}` });
        await admin.close();
        (await migrate({ database })).unwrap();
        (await migrate({ database: mirrorDatabase })).unwrap();
    });

    afterAll(async () => {
        await clickhouse.shutdown();
    });

    it('writes every event to both databases and reads from the primary only', async () => {
        clickhouse.addRaw([event(), event(), event()]);
        (await clickhouse.flush()).unwrap();

        expect(await rows(database)).toBe(3);
        expect(await rows(mirrorDatabase)).toBe(3);

        const mirror = clickhouseClient({ url: mirrorUrl })!;
        await mirror.insert({ table: 'raw_events', values: [event()], format: 'JSONEachRow' });
        await mirror.close();
        expect(await rows(mirrorDatabase)).toBe(4);

        const start = new Date(day);
        start.setUTCHours(0, 0, 0, 0);
        const end = new Date(start.getTime() + 86_400_000);
        const counted = (await clickhouse.getDailyCounter({ accountId, metric: 'proxy', dimension: 'none', timeframe: { start, end } })).unwrap();
        expect(counted.series[0]!.days.reduce((sum, d) => sum + d.value, 0)).toBe(3);
    });
});
