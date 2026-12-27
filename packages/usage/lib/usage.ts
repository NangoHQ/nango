import tracer from 'dd-trace';

import db from '@nangohq/database';
import { records } from '@nangohq/records';
import { connectionService, environmentService, getPlan } from '@nangohq/shared';
import { Err, metrics, Ok } from '@nangohq/utils';

import { UsageCache } from './cache.js';
import { Clickhouse } from './clickhouse/clickhouse.js';
import { AVG_METRICS, COUNTER_METRICS } from './clickhouse/clickhouse.query.js';
import { logger } from './logger.js';
import { usageMetrics } from './metrics.js';

import type {
    AvgUsageMetric,
    CounterUsageMetric,
    GetDailyCounterQuery,
    GetDailyCounterResult,
    GetDailySumAndBatchesQuery,
    GetDailySumAndBatchesResult,
    GetDailySumAndBatchesSeries,
    GetTopDimensionValuesQuery,
    GetTopDimensionValuesResult
} from './clickhouse/clickhouse.query.js';
import type { getRedis } from '@nangohq/kvstore';
import type { BillingUsageMetric, BillingUsageMetrics, BreakdownDimensions, GetBillingUsageOpts, UsageMetric } from '@nangohq/types';
import type { Result } from '@nangohq/utils';

const cacheKeyPrefix = 'usageV2';

async function resolveEnvironmentNamesInBreakdown(
    usage: BillingUsageMetrics,
    breakdown: { [M in UsageMetric]?: BreakdownDimensions[M] | undefined } | undefined
): Promise<void> {
    const metrics = (Object.keys(breakdown ?? {}) as UsageMetric[]).filter((m) => breakdown?.[m] === 'environment_id');
    if (metrics.length === 0) return;
    const series = metrics.flatMap((m) => usage[m]?.breakdown ?? []).filter((s) => s.group && s.group.value !== 'rest');
    const envIds = series.map((s) => Number(s.group!.value)).filter(Number.isFinite);
    if (envIds.length === 0) return;
    const names = await environmentService.getEnvironmentNamesByIds(envIds);
    for (const s of series) {
        const name = names.get(Number(s.group!.value));
        if (name) s.group!.value = name;
    }
}

export interface UsageStatus {
    accountId: number;
    metric: UsageMetric;
    current: number;
}

export interface IUsageTracker {
    get(params: { accountId: number; metric: UsageMetric }): Promise<Result<UsageStatus>>;
    getAll(accountId: number): Promise<Result<Record<UsageMetric, UsageStatus>>>;
    incr(params: { accountId: number; metric: UsageMetric; delta?: number; forceRevalidation?: boolean }): Promise<Result<UsageStatus>>;
    revalidate({ accountId, metric }: { accountId: number; metric: UsageMetric }): Promise<Result<void>>;
    getBillingUsage(subscriptionId: string, accountId: number, opts?: GetBillingUsageOpts): Promise<Result<BillingUsageMetrics>>;
    getTopDimensionValues(params: GetTopDimensionValuesParams): Promise<Result<GetTopDimensionValuesResult>>;
}

export interface GetTopDimensionValuesParams {
    accountId: number;
    metric: UsageMetric;
    dimension: string;
    timeframe: { start: Date; end: Date };
    // Case-insensitive substring match on the dimension value (empty → none).
    search?: string | undefined;
    // Zero-based page index; page size is fixed server-side.
    page: number;
}

export class UsageTrackerNoOps implements IUsageTracker {
    public async get({ accountId, metric }: { accountId: number; metric: UsageMetric }): Promise<Result<UsageStatus>> {
        return Promise.resolve(
            Ok({
                accountId,
                metric,
                current: 0
            })
        );
    }

    public async getAll(accountId: number): Promise<Result<Record<UsageMetric, UsageStatus>>> {
        const result: Record<UsageMetric, UsageStatus> = {} as Record<UsageMetric, UsageStatus>;
        for (const metric of Object.keys(usageMetrics) as UsageMetric[]) {
            result[metric] = {
                accountId,
                metric,
                current: 0
            };
        }
        return Promise.resolve(Ok(result));
    }

    public async incr({ accountId, metric, delta = 1 }: { accountId: number; metric: UsageMetric; delta?: number }): Promise<Result<UsageStatus>> {
        return Promise.resolve(
            Ok({
                accountId,
                metric,
                current: delta
            })
        );
    }

    public async revalidate(): Promise<Result<void>> {
        return Promise.resolve(Ok(undefined));
    }

    public async getBillingUsage(_subscriptionId: string, _accountId: number, _opts?: GetBillingUsageOpts): Promise<Result<BillingUsageMetrics>> {
        return Promise.resolve(Ok({}));
    }

    public async getTopDimensionValues(params: GetTopDimensionValuesParams): Promise<Result<GetTopDimensionValuesResult>> {
        return Promise.resolve(Ok({ accountId: params.accountId, metric: params.metric, dimension: params.dimension, values: [], hasMore: false }));
    }
}

export class UsageTracker implements IUsageTracker {
    private cache: UsageCache;
    private clickhouse: Clickhouse | null = null;

    constructor(redis: Awaited<ReturnType<typeof getRedis>>) {
        this.cache = new UsageCache(redis);
    }

    private getClickhouse(): Clickhouse {
        if (!this.clickhouse) {
            this.clickhouse = new Clickhouse();
        }
        return this.clickhouse;
    }

    public async get({ accountId, metric }: { accountId: number; metric: UsageMetric }): Promise<Result<UsageStatus>> {
        const now = new Date();
        const { cacheKey } = UsageTracker.getCacheEntryProps({ accountId, metric, now });
        const entry = await this.cache.get(cacheKey);
        if (entry.isErr()) {
            metrics.increment(metrics.Types.BILLING_USAGE_TRACKER_CALLS, 1, { op: 'get', metric, result: 'error' });
            return Err(entry.error);
        }
        const result = entry.value === null ? 'null' : entry.value.revalidateAfter < now.getTime() ? 'stale' : 'fresh';
        if (result !== 'fresh') {
            void this.revalidate({ accountId, metric });
        }
        metrics.increment(metrics.Types.BILLING_USAGE_TRACKER_CALLS, 1, { op: 'get', metric, result });
        return Ok({
            accountId,
            metric,
            current: entry.value?.count || 0
        });
    }

    public async getAll(accountId: number): Promise<Result<Record<UsageMetric, UsageStatus>>> {
        const now = new Date();
        const results: Record<UsageMetric, UsageStatus> = {} as Record<UsageMetric, UsageStatus>;
        await Promise.all(
            Object.keys(usageMetrics).map(async (metric) => {
                const { cacheKey } = UsageTracker.getCacheEntryProps({ accountId, metric: metric as UsageMetric, now });
                const entry = await this.cache.get(cacheKey);
                if (entry.isErr()) {
                    metrics.increment(metrics.Types.BILLING_USAGE_TRACKER_CALLS, 1, { op: 'get', metric, result: 'error' });
                    return;
                }
                const result = entry.value === null ? 'null' : entry.value.revalidateAfter < now.getTime() ? 'stale' : 'fresh';
                if (result !== 'fresh') {
                    void this.revalidate({ accountId, metric: metric as UsageMetric });
                }
                metrics.increment(metrics.Types.BILLING_USAGE_TRACKER_CALLS, 1, { op: 'get', metric, result });
                results[metric as UsageMetric] = {
                    accountId,
                    metric: metric as UsageMetric,
                    current: entry.value?.count || 0
                };
            })
        );
        return Ok(results);
    }

    public async incr({
        accountId,
        metric,
        delta = 1,
        forceRevalidation = false
    }: {
        accountId: number;
        metric: UsageMetric;
        delta?: number;
        forceRevalidation?: boolean;
    }): Promise<Result<UsageStatus>> {
        const now = new Date();
        const { cacheKey, ttlMs } = UsageTracker.getCacheEntryProps({ accountId, metric, now });
        const entry = await this.cache.incr(cacheKey, { delta, ttlMs });
        if (entry.isErr()) {
            metrics.increment(metrics.Types.BILLING_USAGE_TRACKER_CALLS, 1, { op: 'incr', metric, result: 'error' });
            return Err(entry.error);
        }

        // revalidate if:
        // - forced
        // - or the entry is stale
        const stale = forceRevalidation || !!(entry.value.revalidateAfter && entry.value.revalidateAfter < now.getTime());
        if (stale) {
            void this.revalidate({ accountId, metric });
        }
        metrics.increment(metrics.Types.BILLING_USAGE_TRACKER_CALLS, 1, { op: 'incr', metric, result: stale ? 'stale' : 'fresh' });

        return Ok({
            accountId,
            metric,
            current: entry.value.count
        });
    }

    public async revalidate({ accountId, metric }: { accountId: number; metric: UsageMetric }): Promise<Result<void>> {
        const source = sources[metric];
        const span = tracer.startSpan('nango.usage.revalidate', {
            tags: { accountId, metric, source }
        });
        // Acquire a lock to avoid multiple revalidations in parallel
        const lockKey = `${cacheKeyPrefix}:revalidate:${accountId}:${source}`;
        const lock = await this.cache.tryAcquireLock(lockKey, { ttlMs: 60_000 });
        if (lock.isErr()) {
            // another revalidation is in progress, skip
            span?.setTag('lock_acquired', false);
            span?.finish();
            return Ok(undefined);
        }
        span?.setTag('lock_acquired', true);
        try {
            return await this._revalidate({ accountId, metric, source, parentSpan: span });
        } finally {
            span?.finish();
        }
    }

    private async _revalidate({
        accountId,
        metric,
        source,
        parentSpan
    }: {
        accountId: number;
        metric: UsageMetric;
        source: string;
        parentSpan: ReturnType<typeof tracer.startSpan> | undefined;
    }): Promise<Result<void>> {
        const span = tracer.startSpan('nango.usage.revalidate.work', {
            tags: { accountId, metric, source },
            ...(parentSpan ? { childOf: parentSpan } : {})
        });
        try {
            const now = new Date();
            switch (metric) {
                case 'connections': {
                    const count = await connectionService.countByAccountId(accountId);
                    const { cacheKey } = UsageTracker.getCacheEntryProps({ accountId, metric, now });
                    const res = await this.cache.overwrite(cacheKey, count);
                    metrics.increment(metrics.Types.BILLING_USAGE_TRACKER_CALLS, 1, { op: 'overwrite', metric, result: res.isErr() ? 'error' : 'written' });
                    return Ok(undefined);
                }
                case 'records': {
                    const count = await this.getRecordsUsage(accountId);
                    if (count.isErr()) {
                        throw count.error;
                    }
                    const { cacheKey } = UsageTracker.getCacheEntryProps({ accountId, metric, now });
                    const res = await this.cache.overwrite(cacheKey, count.value);
                    metrics.increment(metrics.Types.BILLING_USAGE_TRACKER_CALLS, 1, { op: 'overwrite', metric, result: res.isErr() ? 'error' : 'written' });
                    span?.setTag('count', count.value);
                    return Ok(undefined);
                }
                case 'proxy':
                case 'function_executions':
                case 'function_compute_gbms':
                case 'function_duration_seconds':
                case 'webhook_forwards':
                case 'function_logs':
                case 'data_transfer':
                case 'tool_calls':
                case 'sync_duration_seconds':
                case 'sync_data_transfer': {
                    const billingUsage = await this.getBillingMetrics(accountId);
                    if (billingUsage.isErr()) {
                        if (billingUsage.error.message === 'rate_limit_exceeded') {
                            span?.setTag('rate_limited', true);
                        }
                        throw billingUsage.error;
                    }
                    // update all billing-related metrics
                    for (const [metric, count] of Object.entries(billingUsage.value)) {
                        const { cacheKey } = UsageTracker.getCacheEntryProps({ accountId, metric: metric as UsageMetric, now });
                        const res = await this.cache.overwrite(cacheKey, count);
                        metrics.increment(metrics.Types.BILLING_USAGE_TRACKER_CALLS, 1, { op: 'overwrite', metric, result: res.isErr() ? 'error' : 'written' });
                    }
                    return Ok(undefined);
                }
                default: {
                    ((_exhaustiveCheck: never) => {
                        throw new Error(`Unhandled usage metric type: ${metric}`);
                    })(metric);
                }
            }
        } catch (err) {
            logger.error(`Failed to revalidate usage for accountId: ${accountId}, metric: ${metric}`, err);
            span?.setTag('error', err);
            return Err(new Error('usage_revalidate_error'));
        } finally {
            span?.finish();
            // Note: not releasing the lock to avoid quick re-entrance in case of error
        }
    }

    public async getTopDimensionValues(params: GetTopDimensionValuesParams): Promise<Result<GetTopDimensionValuesResult>> {
        // The (metric, dimension) pair is validated upstream by the controller's
        // zod schema. The CH discriminated union enforces it at compile time,
        // but the narrowing is lost at this public boundary — cast safely.
        return this.getClickhouse().getTopDimensionValues(params as GetTopDimensionValuesQuery);
    }

    public async getBillingUsage(_subscriptionId: string, accountId: number, opts?: GetBillingUsageOpts): Promise<Result<BillingUsageMetrics>> {
        if (opts?.granularity === 'day' && opts.timeframe?.start && opts.timeframe?.end) {
            return this.getBillingUsageFromClickhouse(accountId, {
                timeframe: opts.timeframe,
                ...(opts.metrics ? { metrics: opts.metrics } : {}),
                ...(opts.breakdown ? { breakdown: opts.breakdown } : {}),
                ...(opts.top !== undefined ? { top: opts.top } : {}),
                ...(opts.filter ? { filter: opts.filter } : {}),
                ...(opts.avgPerDay ? { avgPerDay: opts.avgPerDay } : {})
            });
        }
        return this.getClickhouse().getCurrentMonthBillingMetrics(accountId, new Date());
    }

    /**
     * Fan-out over in-scope metrics: counters via `getDailyCounter`, AVG via
     * `getDailySumAndBatches`. When `breakdown` is set for a metric, only the
     * breakdown call runs — the returned BillingUsageMetric has `usage: []` at
     * the top level (per-day points live under `breakdown`) and `total` set to
     * the global (sum across the top-N + 'rest' series, which partition every
     * row). A per-metric `filter` rides along on the breakdown call (different
     * dim), narrowing `total` to the filtered global.
     */
    private async getBillingUsageFromClickhouse(
        accountId: number,
        opts: {
            timeframe: { start: Date; end: Date };
            metrics?: UsageMetric[];
            breakdown?: { [M in UsageMetric]?: BreakdownDimensions[M] | undefined };
            top?: number;
            // Per-metric row-level filter. May combine with `breakdown` on the
            // same metric when the dimensions differ; the controller rejects the
            // same-dim combination.
            filter?: { [M in UsageMetric]?: { dimension: BreakdownDimensions[M]; value: string } | undefined };
            // AVG metrics as point-in-time daily counts instead of the billing running-average.
            avgPerDay?: boolean;
        }
    ): Promise<Result<BillingUsageMetrics>> {
        const { timeframe, metrics: scopedMetrics, breakdown, top, filter, avgPerDay } = opts;
        const avgToUsage = avgPerDay ? toPerDayAvg : toRunningAvgUsage;
        const scope = scopedMetrics ? new Set(scopedMetrics) : null;
        const inScope = (m: UsageMetric): boolean => !scope || scope.has(m);
        const counterMetrics: CounterUsageMetric[] = COUNTER_METRICS.filter(inScope);
        const avgMetrics: AvgUsageMetric[] = AVG_METRICS.filter(inScope);
        const counterNoDim = counterMetrics.filter((m) => !breakdown?.[m]);
        const avgNoDim = avgMetrics.filter((m) => !breakdown?.[m]);
        const ch = this.getClickhouse();

        // `filter[m]` is the per-metric filter typed as
        // `{ dimension: BreakdownDimensions[m]; value: string } | undefined`.
        // TypeScript can't narrow the union when `m` is a generic counter
        // metric, so we cast at the call site — the value is validated by
        // the controller's discriminated zod schema before we get here.
        const filterFor = <M extends UsageMetric>(m: M): { dimension: BreakdownDimensions[M]; value: string } | undefined =>
            filter?.[m] as { dimension: BreakdownDimensions[M]; value: string } | undefined;
        // Spread helper so a filter can ride along with a breakdown call when
        // both are set for a metric (different dims). The SQL applies the filter
        // in the breakdown branch's WHERE; the controller rejects same-dim.
        const filterOpt = <M extends UsageMetric>(m: M): { filter: { dimension: BreakdownDimensions[M]; value: string } } | Record<string, never> => {
            const f = filterFor(m);
            return f ? { filter: f } : {};
        };
        // Base calls — `dimension: 'none'` is valid for every variant.
        // Filter forces a cast to the discriminated union because TS can't
        // narrow `BreakdownDimensions[M]` while iterating a union-typed `m`;
        // safe because controller-side zod validates the (metric, dim) pair.
        const counterBaseP = Promise.all(
            counterNoDim.map((m) =>
                ch.getDailyCounter({ accountId, metric: m, dimension: 'none', timeframe, ...filterOpt(m) } as GetDailyCounterQuery).then((r) => [m, r] as const)
            )
        );
        const avgBaseP = Promise.all(
            avgNoDim.map((m) =>
                ch
                    .getDailySumAndBatches({
                        accountId,
                        metric: m,
                        dimension: 'none',
                        timeframe,
                        ...filterOpt(m)
                    } as GetDailySumAndBatchesQuery)
                    .then((r) => [m, r] as const)
            )
        );

        // Breakdown calls — unrolled per-metric so `metric: '<literal>'` picks
        // the right `GetDailyCounterQuery` variant and `dimension: breakdown.<m>`
        // is typed as `BreakdownDimensions[<m>]`. No cast needed.
        const topOpt = top !== undefined ? { top } : {};
        const counterBreakdownCalls = [
            inScope('proxy') && breakdown?.proxy
                ? ch
                      .getDailyCounter({
                          accountId,
                          metric: 'proxy',
                          dimension: breakdown.proxy,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('proxy')
                      })
                      .then((r) => ['proxy' as const, r] as const)
                : null,
            inScope('function_executions') && breakdown?.function_executions
                ? ch
                      .getDailyCounter({
                          accountId,
                          metric: 'function_executions',
                          dimension: breakdown.function_executions,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('function_executions')
                      })
                      .then((r) => ['function_executions' as const, r] as const)
                : null,
            inScope('function_logs') && breakdown?.function_logs
                ? ch
                      .getDailyCounter({
                          accountId,
                          metric: 'function_logs',
                          dimension: breakdown.function_logs,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('function_logs')
                      })
                      .then((r) => ['function_logs' as const, r] as const)
                : null,
            inScope('function_compute_gbms') && breakdown?.function_compute_gbms
                ? ch
                      .getDailyCounter({
                          accountId,
                          metric: 'function_compute_gbms',
                          dimension: breakdown.function_compute_gbms,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('function_compute_gbms')
                      })
                      .then((r) => ['function_compute_gbms' as const, r] as const)
                : null,
            inScope('function_duration_seconds') && breakdown?.function_duration_seconds
                ? ch
                      .getDailyCounter({
                          accountId,
                          metric: 'function_duration_seconds',
                          dimension: breakdown.function_duration_seconds,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('function_duration_seconds')
                      })
                      .then((r) => ['function_duration_seconds' as const, r] as const)
                : null,
            inScope('webhook_forwards') && breakdown?.webhook_forwards
                ? ch
                      .getDailyCounter({
                          accountId,
                          metric: 'webhook_forwards',
                          dimension: breakdown.webhook_forwards,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('webhook_forwards')
                      })
                      .then((r) => ['webhook_forwards' as const, r] as const)
                : null,
            inScope('data_transfer') && breakdown?.data_transfer
                ? ch
                      .getDailyCounter({
                          accountId,
                          metric: 'data_transfer',
                          dimension: breakdown.data_transfer,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('data_transfer')
                      })
                      .then((r) => ['data_transfer' as const, r] as const)
                : null,
            inScope('tool_calls') && breakdown?.tool_calls
                ? ch
                      .getDailyCounter({
                          accountId,
                          metric: 'tool_calls',
                          dimension: breakdown.tool_calls,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('tool_calls')
                      })
                      .then((r) => ['tool_calls' as const, r] as const)
                : null,
            inScope('sync_duration_seconds') && breakdown?.sync_duration_seconds
                ? ch
                      .getDailyCounter({
                          accountId,
                          metric: 'sync_duration_seconds',
                          dimension: breakdown.sync_duration_seconds,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('sync_duration_seconds')
                      })
                      .then((r) => ['sync_duration_seconds' as const, r] as const)
                : null,
            inScope('sync_data_transfer') && breakdown?.sync_data_transfer
                ? ch
                      .getDailyCounter({
                          accountId,
                          metric: 'sync_data_transfer',
                          dimension: breakdown.sync_data_transfer,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('sync_data_transfer')
                      })
                      .then((r) => ['sync_data_transfer' as const, r] as const)
                : null
        ].filter((p): p is NonNullable<typeof p> => p !== null);
        const counterBreakdownP = Promise.all(counterBreakdownCalls);

        const avgBreakdownCalls = [
            inScope('records') && breakdown?.records
                ? ch
                      .getDailySumAndBatches({
                          accountId,
                          metric: 'records',
                          dimension: breakdown.records,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('records')
                      })
                      .then((r) => ['records' as const, r] as const)
                : null,
            inScope('connections') && breakdown?.connections
                ? ch
                      .getDailySumAndBatches({
                          accountId,
                          metric: 'connections',
                          dimension: breakdown.connections,
                          timeframe,
                          ...topOpt,
                          ...filterOpt('connections')
                      })
                      .then((r) => ['connections' as const, r] as const)
                : null
        ].filter((p): p is NonNullable<typeof p> => p !== null);
        const avgBreakdownP = Promise.all(avgBreakdownCalls);

        const [counterBaseResults, avgBaseResults, counterBreakdowns, avgBreakdowns] = await Promise.all([
            counterBaseP,
            avgBaseP,
            counterBreakdownP,
            avgBreakdownP
        ]);

        const result: BillingUsageMetrics = {};
        for (const [metric, res] of counterBaseResults) {
            if (res.isErr()) return Err(res.error);
            result[metric] = toCounterBillingMetric(metric, res.value);
        }
        for (const [metric, res] of avgBaseResults) {
            if (res.isErr()) return Err(res.error);
            // Empty series (filter matched no rows, or no events in window):
            // emit a zero-valued cumulative metric so the downstream API
            // formatter doesn't fall back to its generic `view_mode: 'periodic'`
            // shape, which is wrong for AVG metrics.
            result[metric] = avgToUsage(res.value)[0] ?? { externalId: metric, total: 0, usage: [], view_mode: 'cumulative' };
        }

        // Breakdown-requested metrics: top-level `usage` is empty (per-day points
        // live under `breakdown`) and `total` is the sum across the top-N + 'rest'
        // series, which partition every row — so it equals the (filtered) global.
        // Counters: sum of per-series totals. AVG: per-dim last-day running
        // averages share a denominator, so their sum is the global average.
        for (const [metric, br] of counterBreakdowns) {
            if (br.isErr()) return Err(br.error);
            const series = toCounterBillingMetricSeries(metric, br.value);
            result[metric] = {
                externalId: metric,
                total: series.reduce((sum, s) => sum + s.total, 0),
                usage: [],
                view_mode: 'periodic',
                breakdown: series
            };
        }
        for (const [metric, br] of avgBreakdowns) {
            if (br.isErr()) return Err(br.error);
            const series = avgToUsage(br.value);
            result[metric] = {
                externalId: metric,
                total: series.reduce((sum, s) => sum + s.total, 0),
                usage: [],
                view_mode: 'cumulative',
                breakdown: series
            };
        }
        await resolveEnvironmentNamesInBreakdown(result, breakdown);
        return Ok(result);
    }

    private static getCacheEntryProps({ accountId, metric, now }: { accountId: number; metric: UsageMetric; now: Date }): { cacheKey: string; ttlMs?: number } {
        const cacheKey = `${cacheKeyPrefix}:${accountId}:${metric}`;
        if (usageMetrics[metric].reset === 'monthly') {
            // monthly metrics have a YYYY-MM suffix
            const yyyymm = now.toISOString().slice(0, 7);
            const untilNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1); // first day of next month
            return {
                cacheKey: `${cacheKey}:${yyyymm}`,
                ttlMs: untilNextMonth.getTime() - now.getTime() + 60 * 1000 // add 1 minute buffer
            };
        }
        return { cacheKey };
    }

    private async getBillingMetrics(accountId: number): Promise<Result<Record<UsageMetric, number>>> {
        const plan = await getPlan(db.knex, { accountId });
        if (plan.isErr()) {
            return Err(plan.error);
        }
        if (!plan.value.orb_subscription_id) {
            return Err(new Error('orb_subscription_id_missing'));
        }
        const billingUsage: Result<BillingUsageMetrics> = await this.getBillingUsage(plan.value.orb_subscription_id, accountId);
        if (billingUsage.isErr()) {
            // Note: errors (including rate limit errors) are not being retried
            // revalidateAfter isn't being updated, so next incr will attempt to revalidate again
            return Err(billingUsage.error);
        }
        const res = {} as Record<UsageMetric, number>;
        for (const [usageMetric, billingMetric] of Object.entries(billingUsage.value)) {
            if (billingMetric) {
                res[usageMetric as UsageMetric] = billingMetric.total;
            }
        }
        return Ok(res);
    }

    private async getRecordsUsage(accountId: number): Promise<Result<number>> {
        const environments = await environmentService.getEnvironmentsByAccountId(accountId);
        if (environments.isErr()) {
            logger.warning('Failed to retrieve environments for account.', { err: environments.error, accountId });
            return Ok(0);
        }

        let count = 0;
        const envs = environments.value;
        if (envs.length > 0) {
            const envIds = envs.map((e) => e.id);
            for await (const recordCounts of records.paginateCounts({ environmentIds: envIds })) {
                if (recordCounts.isErr()) {
                    return Err(recordCounts.error);
                }
                if (recordCounts.value.length === 0) {
                    continue;
                }
                const connectionIds = recordCounts.value.map((r) => r.connection_id);
                for await (const connPage of connectionService.paginateConnections({ connectionIds })) {
                    if (connPage.isErr()) {
                        return Err(connPage.error);
                    }
                    for (const conn of connPage.value) {
                        // sum records data for this connection. There might be multiple models or variants for the same connection
                        const sum = recordCounts.value
                            .filter((r) => r.connection_id === conn.connection.id)
                            .reduce((acc, curr) => {
                                acc += curr.count;
                                return acc;
                            }, 0);
                        count += sum;
                    }
                }
            }
        }
        return Ok(count);
    }
}

const sources: Record<UsageMetric, string> = {
    // source of truth for connections and records is main internal db
    connections: 'db:connections',
    records: 'db:records',
    // billing related metrics are fetched from the same billing endpoint, hence the same source
    proxy: 'billing:subscription:usage',
    function_executions: 'billing:subscription:usage',
    function_compute_gbms: 'billing:subscription:usage',
    function_duration_seconds: 'billing:subscription:usage',
    webhook_forwards: 'billing:subscription:usage',
    function_logs: 'billing:subscription:usage',
    data_transfer: 'billing:subscription:usage',
    tool_calls: 'billing:subscription:usage',
    sync_duration_seconds: 'billing:subscription:usage',
    sync_data_transfer: 'billing:subscription:usage'
};

/**
 * Turns the per-day `(sum, batches)` accumulators returned by
 * `Clickhouse.getDailySumAndBatches` into `BillingUsageMetric[]` with
 * `view_mode='cumulative'` — the wire shape the dashboard consumes for
 * `records` / `connections`. One `BillingUsageMetric` per series (no-dim → 1;
 * dim → one per dim value with `group: {key, value}`).
 *
 * Walks each series in day order, accumulates `running_sum` and
 * `running_batches`, and emits `Math.round(running_sum / running_batches)` per
 * day.
 *
 * Dim-breakdown additivity contract: per-dim series share the same global
 * per-day batches (by design of `getDailySumAndBatches`' dim branch), so the
 * sum of per-dim running averages equals the global running average exactly
 * at every day — the breakdown decomposes the bill total rather than being
 * a "size when active" view.
 *
 * Worked example (10×100 vs 2×1000 → 100, 250) lives in
 * `getDailySumAndBatches`' docstring.
 */
export function toRunningAvgUsage(result: GetDailySumAndBatchesResult): BillingUsageMetric[] {
    return result.series.map((series) => seriesToAvg(result.metric, series, false)).filter((m): m is BillingUsageMetric => m !== null);
}

/**
 * Per-day value (the point-in-time count each day) rather than the month's running average.
 * The Free caps view uses this: connections/records are capped as a point-in-time maximum, so
 * plotting the concurrent daily count (with its cap line) is meaningful, unlike the billing
 * running-average. Keeps `view_mode: 'cumulative'` so the chart still renders it as an area.
 */
export function toPerDayAvg(result: GetDailySumAndBatchesResult): BillingUsageMetric[] {
    return result.series.map((series) => seriesToAvg(result.metric, series, true)).filter((m): m is BillingUsageMetric => m !== null);
}

function seriesToAvg(metric: GetDailySumAndBatchesResult['metric'], series: GetDailySumAndBatchesSeries, perDay: boolean): BillingUsageMetric | null {
    if (series.days.length === 0) {
        return null;
    }

    const sorted = [...series.days].sort((a, b) => a.day.getTime() - b.day.getTime());

    let runningSum = 0;
    let runningBatches = 0;
    const usage: BillingUsageMetric['usage'] = [];
    for (const day of sorted) {
        runningSum += day.sum;
        runningBatches += day.batches;
        // Running average over the month (billing view) vs the day's own value (point-in-time
        // view for the Free caps chart, where the cap is a concurrent maximum).
        const sum = perDay ? day.sum : runningSum;
        const batches = perDay ? day.batches : runningBatches;
        if (batches === 0) {
            // Defensive: a series shouldn't appear with batches=0 (the SQL filters
            // empty-day groups out), but if it does we skip rather than divide by zero.
            continue;
        }
        // Ship the float — Orb returns floats too (e.g. 583418434.4342688).
        // Rounding here crushes low-volume breakdown series to 0 (e.g. 1
        // record split across 3 dims renders as 0, 0, 0). Presentation
        // layer decides how to format.
        usage.push({
            timeframeStart: day.day,
            timeframeEnd: addOneDay(day.day),
            quantity: sum / batches
        });
    }

    if (usage.length === 0) {
        return null;
    }

    const lastQuantity = usage[usage.length - 1]!.quantity;
    const base: BillingUsageMetric = {
        externalId: metric,
        total: lastQuantity,
        usage,
        view_mode: 'cumulative'
    };
    if ('dimension' in series) {
        if ('isRest' in series) {
            base.group = { key: series.dimension, value: 'rest' };
            base.isRest = true;
        } else {
            base.group = { key: series.dimension, value: String(series.dimensionValue) };
        }
    }
    return base;
}

function addOneDay(d: Date): Date {
    const out = new Date(d);
    out.setUTCDate(out.getUTCDate() + 1);
    return out;
}

// Counter metrics are always `view_mode='periodic'` (Orb's same shape — daily
// deltas not running totals); the dashboard adds them itself if needed.
export function toCounterBillingMetric(metric: CounterUsageMetric, result: GetDailyCounterResult): BillingUsageMetric {
    return toCounterBillingMetricSeries(metric, result)[0] ?? { externalId: metric, total: 0, usage: [], view_mode: 'periodic' };
}

/**
 * Multi-series counter result from `Clickhouse.getDailyCounter` with a
 * dimension set → `BillingUsageMetric[]`. One entry per series (top-N + 'rest')
 * carrying its own `group: {key, value}` so the dashboard can render them as
 * separate lines.
 */
export function toCounterBillingMetricSeries(metric: CounterUsageMetric, result: GetDailyCounterResult): BillingUsageMetric[] {
    return result.series.map((series) => {
        let total = 0;
        const usage = series.days.map((d) => {
            total += d.value;
            return {
                timeframeStart: d.day,
                timeframeEnd: addOneDay(d.day),
                quantity: d.value
            };
        });
        const out: BillingUsageMetric = {
            externalId: metric,
            total,
            usage,
            view_mode: 'periodic'
        };
        if ('dimension' in series) {
            if ('isRest' in series) {
                out.group = { key: series.dimension, value: 'rest' };
                out.isRest = true;
            } else {
                out.group = { key: series.dimension, value: String(series.dimensionValue) };
            }
        }
        return out;
    });
}
