import { describe, expect, it } from 'vitest';

import { buildScenarioHistogram, metricsScenarios, parseSeries } from './metricsScenarios';

const now = new Date('2026-12-11T10:00:00Z');

describe('parseSeries', () => {
    it('turns each day into a histogram entry relative to today', () => {
        expect(parseSeries('1:10:2:1:3:0:0,0:4:0:0:0:1:2', now)).toStrictEqual([
            { key: '2026-12-10', total: 16, success: 10, failed: 2, timeout: 1, cancelled: 3, running: 0, waiting: 0 },
            { key: '2026-12-11', total: 7, success: 4, failed: 0, timeout: 0, cancelled: 0, running: 1, waiting: 2 }
        ]);
    });
});

describe('metricsScenarios', () => {
    it('gives every scenario with data at least one feature with data', () => {
        for (const scenario of metricsScenarios.filter((s) => s.series || Object.keys(s.profiles).length > 0)) {
            const types = [...Object.keys(scenario.series ?? {}), ...Object.keys(scenario.profiles)] as Parameters<typeof buildScenarioHistogram>[1][];
            const total = types.flatMap((type) => buildScenarioHistogram(scenario, type, now)).reduce((sum, day) => sum + day.total, 0);
            expect(total, scenario.id).toBeGreaterThan(0);
        }
    });

    it('has unique ids', () => {
        const ids = metricsScenarios.map((s) => s.id);
        expect(new Set(ids).size).toBe(ids.length);
    });
});
