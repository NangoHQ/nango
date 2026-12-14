import { describe, expect, it } from 'vitest';

import {
    fillDays,
    formatCountWithUnit,
    formatDay,
    formatFailureLabel,
    formatFailureRate,
    formatSuccessRate,
    getFeatures,
    gridOrder,
    rangeEnd,
    rangeStart,
    summarize,
    visibleStatuses,
    yAxisMax
} from './metrics.js';

import type { InsightsHistogramEntry } from '@nangohq/types';

const now = new Date('2026-12-11T02:30:00+05:00');

function entry(key: string, counts: Partial<Omit<InsightsHistogramEntry, 'key' | 'total'>>): InsightsHistogramEntry {
    const full = { success: 0, failed: 0, timeout: 0, cancelled: 0, running: 0, waiting: 0, ...counts };
    return { key, total: Object.values(full).reduce((a, b) => a + b, 0), ...full };
}

describe('range', () => {
    it('covers 14 UTC days including today', () => {
        expect(rangeStart(now).toISOString()).toBe('2026-11-27T00:00:00.000Z');
        expect(rangeEnd(now).toISOString()).toBe('2026-12-11T00:00:00.000Z');
    });
});

describe('fillDays', () => {
    it('returns 14 days and fills missing ones with zeros', () => {
        const days = fillDays([entry('2026-12-10', { success: 3, failed: 1 })], now);
        expect(days).toHaveLength(14);
        expect(days[0]!.key).toBe('2026-11-27');
        expect(days[13]).toMatchObject({ key: '2026-12-10', total: 4, counts: { success: 3, failed: 1, timeout: 0 } });
        expect(days[12]).toMatchObject({ key: '2026-12-09', total: 0 });
    });

    it('ignores buckets outside the range', () => {
        const days = fillDays([entry('2026-11-26', { success: 9 })], now);
        expect(summarize(days).total).toBe(0);
    });
});

describe('summarize and labels', () => {
    it('counts timeouts as failures and leaves in-flight runs out of the rate', () => {
        const summary = summarize(fillDays([entry('2026-12-10', { success: 90, failed: 5, timeout: 5, running: 50, waiting: 50 })], now));
        expect(summary.failures).toBe(10);
        expect(summary.finished).toBe(100);
        expect(formatFailureLabel(summary)).toBe('10.0% failed');
        expect(formatFailureRate(summary)).toBe('10.0%');
        expect(formatSuccessRate(summary)).toBe('90.0%');
    });

    it('shows tiny and zero failure rates', () => {
        expect(formatFailureLabel(summarize(fillDays([entry('2026-12-10', { success: 5000, failed: 1 })], now)))).toBe('<0.1% failed');
        expect(formatFailureRate(summarize(fillDays([entry('2026-12-10', { success: 5000, failed: 1 })], now)))).toBe('<0.1%');
        expect(formatSuccessRate(summarize(fillDays([entry('2026-12-10', { success: 5000, failed: 1 })], now)))).toBe('>99.9%');
        expect(formatSuccessRate(summarize(fillDays([entry('2026-12-10', { success: 5 })], now)))).toBe('100%');
        expect(formatFailureLabel(summarize(fillDays([entry('2026-12-10', { success: 5 })], now)))).toBe('No failures');
        expect(formatFailureRate(summarize(fillDays([entry('2026-12-10', { success: 5 })], now)))).toBe('0%');
        expect(formatFailureLabel(summarize(fillDays([entry('2026-12-10', { running: 5 })], now)))).toBe('No failures');
        expect(formatFailureRate(summarize(fillDays([entry('2026-12-10', { running: 5 })], now)))).toBe('–');
    });

    it('picks the busiest day', () => {
        const summary = summarize(fillDays([entry('2026-12-01', { success: 7 }), entry('2026-12-10', { success: 3 })], now));
        expect(formatDay(summary.busiestDay!.date)).toBe('Dec 1');
        expect(summary.busiestDay!.total).toBe(7);
    });
});

describe('gridOrder', () => {
    const order = (expanded: string[]) => gridOrder(['a', 'b', 'c', 'd', 'e'], (card) => expanded.includes(card)).join('');

    it('keeps the order when nothing is expanded', () => {
        expect(order([])).toBe('abcde');
    });

    it('keeps an expanded card in its row and moves its row partner below', () => {
        expect(order(['b'])).toBe('bacde');
        expect(order(['a'])).toBe('abcde');
        expect(order(['d'])).toBe('abdce');
        expect(order(['b', 'c'])).toBe('bcade');
    });
});

describe('yAxisMax', () => {
    it.each([
        [0, 2],
        [1, 2],
        [3, 4],
        [7, 8],
        [10, 10],
        [59, 100],
        [275, 500],
        [3000, 5000]
    ])('rounds %i up to %i', (busiest, max) => {
        expect(yAxisMax(busiest)).toBe(max);
    });
});

describe('visibleStatuses', () => {
    it('adds statuses a feature does not expect when the data has them', () => {
        const proxy = getFeatures('dev').find((f) => f.key === 'proxy')!;
        expect(visibleStatuses(proxy, summarize(fillDays([], now)))).toEqual(['success', 'failed']);
        expect(visibleStatuses(proxy, summarize(fillDays([entry('2026-12-10', { timeout: 1 })], now)))).toEqual(['success', 'failed', 'timeout']);
    });
});

describe('formatCountWithUnit', () => {
    it('uses the singular for one', () => {
        expect(formatCountWithUnit(1, 'attempts')).toBe('1 attempt');
        expect(formatCountWithUnit(0, 'attempts')).toBe('0 attempts');
        expect(formatCountWithUnit(1200, 'runs')).toBe('1,200 runs');
    });
});
