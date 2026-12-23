import { describe, expect, it } from 'vitest';

import { logsTimeRangePresets } from './logs.js';
import {
    days,
    fixedLabel,
    formatDuration,
    hours,
    isLegacyTimeRange,
    minutes,
    parseDuration,
    parseTimeRange,
    roundDuration,
    timeRangeLabel,
    timeRangeToParams
} from './timeRange.js';

import type { TimeRange, TimeRangeParams } from './timeRange.js';

const fallback: TimeRange = { kind: 'relative', ms: hours(24) };
const now = new Date(2026, 11, 1, 14, 0);

describe('durations', () => {
    it.each([
        [minutes(15), '15m'],
        [hours(1), '1h'],
        [hours(24), '24h'],
        [days(3), '3d'],
        [days(14), '14d']
    ])('round-trips %i ms as %s', (ms, text) => {
        expect(formatDuration(ms)).toBe(text);
        expect(parseDuration(text)).toBe(ms);
    });

    it.each(['', '0h', '24', 'h', '1w', '1.5h'])('rejects %j', (text) => {
        expect(parseDuration(text)).toBeNull();
    });
});

describe('roundDuration', () => {
    it.each([
        [minutes(14.6), minutes(15)],
        [minutes(0.2), minutes(1)],
        [hours(2) + minutes(40), hours(3)],
        [hours(23) + minutes(40), hours(24)],
        [minutes(5556), days(4)],
        [days(10) + hours(11), days(10)]
    ])('rounds %i ms to %i ms', (ms, rounded) => {
        expect(roundDuration(ms)).toBe(rounded);
    });
});

describe('parseTimeRange', () => {
    const from = new Date(2026, 10, 14, 9, 0);
    const to = new Date(2026, 10, 14, 11, 0);
    const legacy = `${from.getTime()},${to.getTime()}`;
    const params = (overrides: Partial<TimeRangeParams>): TimeRangeParams => ({ period: null, from: null, to: null, live: null, ...overrides });

    it('reads a relative period', () => {
        expect(parseTimeRange(params({ period: '3d' }), fallback, now)).toEqual({ kind: 'relative', ms: days(3) });
    });

    it('reads from and to as fixed', () => {
        expect(parseTimeRange(params({ from: from.getTime(), to: to.getTime() }), fallback, now)).toEqual({ kind: 'fixed', from, to });
    });

    it('slides an old from,to period, as it did before live=false', () => {
        expect(parseTimeRange(params({ period: legacy }), fallback, now)).toEqual({ kind: 'relative', ms: hours(2) });
        expect(parseTimeRange(params({ period: legacy, live: true }), fallback, now)).toEqual({ kind: 'relative', ms: hours(2) });
    });

    it('keeps an old from,to period fixed when the link has live=false', () => {
        expect(parseTimeRange(params({ period: legacy, live: false }), fallback, now)).toEqual({ kind: 'fixed', from, to });
    });

    it('freezes the fallback when a link has live=false and no period', () => {
        expect(parseTimeRange(params({ live: false }), fallback, now)).toEqual({ kind: 'fixed', from: new Date(now.getTime() - hours(24)), to: now });
    });

    it.each([
        params({}),
        params({ period: 'garbage' }),
        params({ period: '5,3', live: false }),
        params({ period: '99999999999999d' }),
        params({ period: '1,Infinity' }),
        params({ from: to.getTime(), to: from.getTime() }),
        params({ from: 1, to: 9e15 })
    ])('falls back on %j', (input) => {
        expect(parseTimeRange(input, fallback, now)).toBe(fallback);
    });

    it('round-trips through timeRangeToParams', () => {
        const fixed: TimeRange = { kind: 'fixed', from, to };
        expect(parseTimeRange(timeRangeToParams(fixed), fallback, now)).toEqual(fixed);
        expect(parseTimeRange(timeRangeToParams(fallback), fallback, now)).toEqual(fallback);
    });

    it('marks old links for rewriting', () => {
        expect(isLegacyTimeRange(params({ period: legacy }))).toBe(true);
        expect(isLegacyTimeRange(params({ live: false }))).toBe(true);
        expect(isLegacyTimeRange(timeRangeToParams({ kind: 'fixed', from, to }))).toBe(false);
    });
});

describe('labels', () => {
    it('names a preset', () => {
        expect(timeRangeLabel({ kind: 'relative', ms: days(7) }, logsTimeRangePresets, now)).toBe('Last 7 days');
    });

    it('names a relative range without a preset', () => {
        expect(timeRangeLabel({ kind: 'relative', ms: hours(2) }, logsTimeRangePresets, now)).toBe('Last 2 hours');
    });

    it('shows times on one day once', () => {
        expect(fixedLabel(new Date(2026, 10, 14, 9, 0), new Date(2026, 10, 14, 11, 0), now)).toBe('Nov 14, 09:00 → 11:00');
    });

    it('shows both days across midnight', () => {
        expect(fixedLabel(new Date(2026, 10, 14, 22, 0), new Date(2026, 10, 15, 2, 30), now)).toBe('Nov 14 22:00 → Nov 15 02:30');
    });

    it('drops times for whole days', () => {
        expect(fixedLabel(new Date(2026, 10, 14), new Date(2026, 10, 16), now)).toBe('Nov 14 → Nov 15');
        expect(fixedLabel(new Date(2026, 10, 14), new Date(2026, 10, 15), now)).toBe('Nov 14');
    });

    it('adds the year outside the current one', () => {
        expect(fixedLabel(new Date(2025, 11, 31, 9, 0), new Date(2025, 11, 31, 10, 0), now)).toBe('Dec 31, 2025, 09:00 → 10:00');
    });
});
