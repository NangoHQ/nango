import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

import { metrics } from '@nangohq/utils';

import { Clickhouse } from './clickhouse.js';

import type { ClickhouseRawUsageEvent } from './clickhouse.js';
import type * as config from './config.js';
import type { Mock } from 'vitest';

const PRIMARY_URL = 'http://primary:8123';
const MIRROR_URL = 'http://mirror:8123';

const clients = vi.hoisted(() => {
    const previous = { CLICKHOUSE_URL: process.env['CLICKHOUSE_URL'] };
    process.env['CLICKHOUSE_URL'] = 'http://primary:8123';
    return Object.assign(new Map<string, { insert: Mock; close: Mock }>(), { previous, unbuildable: undefined as string | undefined, mirrorOn: true });
});

afterAll(() => {
    for (const [name, value] of Object.entries(clients.previous)) {
        if (value === undefined) {
            delete process.env[name];
        } else {
            process.env[name] = value;
        }
    }
});

vi.mock('@nangohq/feature-flags', () => ({ getFlags: () => ({ isClickhouseMirrorEnabled: () => Promise.resolve(clients.mirrorOn) }) }));

vi.mock('./config.js', async (importOriginal) => {
    const original = await importOriginal<typeof config>();
    return {
        ...original,
        clickhouseClient: (opts?: { url?: string }) => {
            if (opts?.url && opts.url === clients.unbuildable) {
                throw new Error('ClickHouse URL is malformed');
            }
            const client = { insert: vi.fn().mockResolvedValue({}), close: vi.fn().mockResolvedValue(undefined) };
            clients.set(opts?.url ?? process.env['CLICKHOUSE_URL']!, client);
            return client;
        }
    };
});

const event = (n: number): ClickhouseRawUsageEvent => ({
    ts: Date.now(),
    idempotency_key: `key-${n}`,
    type: 'usage.proxy',
    value: 1,
    account_id: 1,
    attributes: { success: true, environmentId: 1, integrationId: 'test', connectionId: 'test' }
});

function build() {
    clients.clear();
    const clickhouse = new Clickhouse({ database: 'usage_test', mirrorUrl: MIRROR_URL });
    return { clickhouse, primary: clients.get(PRIMARY_URL)!, mirror: clients.get(MIRROR_URL)! };
}

describe('Clickhouse mirror', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        clients.mirrorOn = true;
    });

    it('inserts every batch into the primary and the mirror', async () => {
        const inc = vi.spyOn(metrics, 'increment').mockImplementation(() => undefined);
        const { clickhouse, primary, mirror } = build();
        const events = [event(1), event(2)];

        clickhouse.addRaw(events);
        expect((await clickhouse.flush()).isOk()).toBe(true);

        expect(primary.insert).toHaveBeenCalledOnce();
        expect(mirror.insert).toHaveBeenCalledOnce();
        expect(primary.insert.mock.calls[0]![0]).toMatchObject({ table: 'raw_events', values: events });
        expect(mirror.insert.mock.calls[0]![0]).toMatchObject({ table: 'raw_events', values: events });
        expect(inc).toHaveBeenCalledWith(metrics.Types.BILLING_USAGE_CLICKHOUSE_BATCHER_INGEST_RESULT, 2, { target: 'primary', success: 'true' });
        expect(inc).toHaveBeenCalledWith(metrics.Types.BILLING_USAGE_CLICKHOUSE_BATCHER_INGEST_RESULT, 2, { target: 'mirror', success: 'true' });

        await clickhouse.shutdown({ timeoutMs: 1000 });
        expect(primary.close).toHaveBeenCalledOnce();
        expect(mirror.close).toHaveBeenCalledOnce();
    });

    it('keeps the primary result and its queue untouched when the mirror fails', async () => {
        const inc = vi.spyOn(metrics, 'increment').mockImplementation(() => undefined);
        const { clickhouse, primary, mirror } = build();
        mirror.insert.mockRejectedValue(new Error('mirror down'));

        clickhouse.addRaw([event(1)]);
        expect((await clickhouse.flush()).isOk()).toBe(true);

        expect(primary.insert).toHaveBeenCalledOnce();
        expect(clickhouse['batcher']!['queue']).toEqual([]);
        expect(clickhouse['mirror']!.batcher['queue']).toHaveLength(1);
        expect(inc).toHaveBeenCalledWith(metrics.Types.BILLING_USAGE_CLICKHOUSE_BATCHER_INGEST_RESULT, 1, { target: 'primary', success: 'true' });
        expect(inc).toHaveBeenCalledWith(metrics.Types.BILLING_USAGE_CLICKHOUSE_BATCHER_RETRY, 1, { target: 'mirror' });
        expect(inc).not.toHaveBeenCalledWith(metrics.Types.BILLING_USAGE_CLICKHOUSE_BATCHER_RETRY, 1, { target: 'primary' });

        expect((await clickhouse.shutdown({ timeoutMs: 1000 })).isOk()).toBe(true);
        expect(inc).toHaveBeenCalledWith(metrics.Types.BILLING_USAGE_CLICKHOUSE_BATCHER_INGEST_RESULT, 1, {
            target: 'mirror',
            success: 'false',
            reason: 'insert_failed'
        });
    });

    it('drains the mirror queue without inserting while the switch is off', async () => {
        const inc = vi.spyOn(metrics, 'increment').mockImplementation(() => undefined);
        const { clickhouse, primary, mirror } = build();
        clients.mirrorOn = false;

        clickhouse.addRaw([event(1)]);
        expect((await clickhouse.flush()).isOk()).toBe(true);

        expect(primary.insert).toHaveBeenCalledOnce();
        expect(mirror.insert).not.toHaveBeenCalled();
        expect(clickhouse['mirror']!.batcher['queue']).toEqual([]);
        expect(inc).toHaveBeenCalledWith(metrics.Types.BILLING_USAGE_CLICKHOUSE_BATCHER_INGEST_RESULT, 1, { target: 'primary', success: 'true' });

        await clickhouse.shutdown({ timeoutMs: 1000 });
    });

    it('writes to the primary alone when the mirror client cannot be built', async () => {
        vi.spyOn(metrics, 'increment').mockImplementation(() => undefined);
        clients.unbuildable = MIRROR_URL;
        const { clickhouse, primary } = build();
        clients.unbuildable = undefined;
        expect(clients.has(MIRROR_URL)).toBe(false);

        clickhouse.addRaw([event(1)]);
        expect((await clickhouse.flush()).isOk()).toBe(true);
        expect(primary.insert).toHaveBeenCalledOnce();

        expect((await clickhouse.shutdown({ timeoutMs: 1000 })).isOk()).toBe(true);
        expect(primary.close).toHaveBeenCalledOnce();
    });

    it('reports a primary failure even when the mirror succeeds', async () => {
        vi.spyOn(metrics, 'increment').mockImplementation(() => undefined);
        const { clickhouse, primary, mirror } = build();
        primary.insert.mockRejectedValue(new Error('primary down'));

        clickhouse.addRaw([event(1)]);
        expect((await clickhouse.flush()).isErr()).toBe(true);

        expect(mirror.insert).toHaveBeenCalledOnce();
        expect(clickhouse['mirror']!.batcher['queue']).toEqual([]);

        await clickhouse.shutdown({ timeoutMs: 1000 });
    });
});
