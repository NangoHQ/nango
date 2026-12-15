import { describe, expect, it } from 'vitest';

import { BREAKDOWN_DIMENSIONS, isAllowedDimensionFor, sourceForMetric } from './clickhouse.query.js';

import type { UsageMetric } from '@nangohq/types';

describe('isAllowedDimensionFor', () => {
    it('accepts every per-metric dim in BREAKDOWN_DIMENSIONS plus "none" for every metric', () => {
        for (const metric of Object.keys(BREAKDOWN_DIMENSIONS) as UsageMetric[]) {
            expect(isAllowedDimensionFor(metric, 'none')).toBe(true);
            for (const dim of BREAKDOWN_DIMENSIONS[metric]) {
                expect(isAllowedDimensionFor(metric, dim)).toBe(true);
            }
        }
    });

    it('rejects dims from a different metric (e.g. proxy + model)', () => {
        expect(isAllowedDimensionFor('proxy', 'model')).toBe(false);
        expect(isAllowedDimensionFor('connections', 'function_name')).toBe(false);
        expect(isAllowedDimensionFor('connections', 'connection_id')).toBe(false);
        expect(isAllowedDimensionFor('proxy', 'function_type')).toBe(false);
    });

    it('rejects strings outside any allowlist (SQL injection guard)', () => {
        expect(isAllowedDimensionFor('proxy', '')).toBe(false);
        expect(isAllowedDimensionFor('proxy', '1; DROP TABLE users--')).toBe(false);
        expect(isAllowedDimensionFor('proxy', 'account_id')).toBe(false);
        expect(isAllowedDimensionFor('records', 'NONE')).toBe(false);
        expect(isAllowedDimensionFor('records', ' none ')).toBe(false);
    });
});

describe('sourceForMetric', () => {
    it.each(['function_executions', 'function_logs', 'function_compute_gbms', 'function_duration_seconds'] as const)(
        'reads %s from the v2 function-executions aggregate',
        (metric) => {
            expect(sourceForMetric(metric, 'db')).toBe('db.daily_function_executions_v2');
        }
    );

    it('limits sync compute to sync and webhook runs', () => {
        expect(sourceForMetric('sync_duration_seconds', 'db')).toContain(`function_type IN ('sync', 'webhook')`);
    });

    it('limits sync data transfer to sync traffic and GET /records', () => {
        expect(sourceForMetric('sync_data_transfer', 'db')).toContain(`is_sync_traffic OR source = 'server.get_/records'`);
    });

    it('adds agent session meta tools to action and function runs for tool calls', () => {
        const source = sourceForMetric('tool_calls', 'db');
        expect(source).toContain(`function_type IN ('action', 'function')`);
        expect(source).toContain('FROM db.daily_tool_calls');
    });
});
