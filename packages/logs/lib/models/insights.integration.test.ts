import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { deleteIndex, migrateMapping } from '../es/helpers.js';
import { indexOperations } from '../es/schema.js';
import { getFormattedOperation } from './helpers.js';
import { insightsRangeStart, retrieveInsights } from './insights.js';
import { createOperation } from './operations.js';

import type { InsightsHistogramEntry, OperationRowInsert } from '@nangohq/types';

const account = { id: 4321, name: 'test' };
const environment = { id: 8765, name: 'dev' };
const day = 86400 * 1000;
const now = Date.now();

function op(data: Omit<Partial<OperationRowInsert>, 'createdAt'> & { createdAt: Date }, env = environment) {
    const { createdAt, ...rest } = data;
    return createOperation(
        getFormattedOperation({ operation: { type: 'sync', action: 'run' }, ...rest, createdAt: createdAt.toISOString() }, { account, environment: env })
    );
}

const daysAgo = (n: number) => new Date(now - n * day);

describe('insights', () => {
    beforeAll(async () => {
        vi.useFakeTimers({ now, toFake: ['Date'] });
        await deleteIndex({ prefix: indexOperations.index });
        await migrateMapping();
    });

    afterAll(() => {
        vi.useRealTimers();
    });

    it('should start the range at UTC midnight 13 days ago', () => {
        expect(insightsRangeStart(new Date('2026-12-11T02:30:00+05:00')).toISOString()).toBe('2026-11-27T00:00:00.000Z');
    });

    it('should count every state per day, within the range, for the requested type only', async () => {
        const rangeStart = insightsRangeStart(new Date(now));
        await op({ createdAt: daysAgo(0), state: 'success' });
        await op({ createdAt: daysAgo(0), state: 'failed' });
        await op({ createdAt: daysAgo(0), state: 'waiting' });
        await op({ createdAt: daysAgo(0), state: 'running' });
        await op({ createdAt: daysAgo(1), state: 'timeout' });
        await op({ createdAt: daysAgo(1), state: 'cancelled' });
        await op({ createdAt: rangeStart, state: 'success' });
        await op({ createdAt: new Date(rangeStart.getTime() - 1), state: 'success' });
        await op({ createdAt: daysAgo(0), state: 'success', operation: { type: 'proxy', action: 'call' } });
        await op({ createdAt: daysAgo(0), state: 'success' }, { id: 1, name: 'prod' });

        const { items } = await retrieveInsights({ accountId: account.id, environmentId: environment.id, types: ['sync:run'] });

        const key = (date: Date) => date.toISOString().slice(0, 10);
        expect(items.filter((item) => item.total > 0)).toStrictEqual<InsightsHistogramEntry[]>([
            { key: key(rangeStart), total: 1, success: 1, failed: 0, timeout: 0, cancelled: 0, running: 0, waiting: 0 },
            { key: key(daysAgo(1)), total: 2, success: 0, failed: 0, timeout: 1, cancelled: 1, running: 0, waiting: 0 },
            { key: key(daysAgo(0)), total: 4, success: 1, failed: 1, timeout: 0, cancelled: 0, running: 1, waiting: 1 }
        ]);
    });
});
