import type { BreakdownDimensions, UsageMetric } from '@nangohq/types';

/**
 * Per-metric whitelist of breakdown dimensions, mirroring the runtime
 * `BREAKDOWN_DIMENSIONS` const in `@nangohq/usage` (a server package the webapp
 * cannot import). The `satisfies` clause keeps each metric constrained to the
 * dimensions the backend accepts for it (`BreakdownDimensions` in `@nangohq/types`).
 */
export const BREAKDOWN_DIMENSIONS = {
    connections: ['integration_id', 'environment_id'],
    records: ['integration_id', 'connection_id', 'model', 'environment_id'],
    proxy: ['integration_id', 'connection_id', 'success', 'environment_id'],
    webhook_forwards: ['integration_id', 'connection_id', 'success', 'environment_id'],
    function_executions: ['integration_id', 'connection_id', 'function_name', 'function_type', 'success', 'environment_id'],
    function_compute_gbms: ['integration_id', 'connection_id', 'function_name', 'function_type', 'success', 'environment_id'],
    function_duration_seconds: ['integration_id', 'connection_id', 'function_name', 'function_type', 'success', 'environment_id'],
    function_logs: ['integration_id', 'connection_id', 'function_name', 'function_type', 'success', 'environment_id'],
    data_transfer: ['environment_id', 'integration_id', 'connection_id', 'source'],
    tool_calls: ['integration_id', 'connection_id', 'function_name', 'function_type', 'success', 'environment_id'],
    sync_duration_seconds: ['integration_id', 'connection_id', 'function_name', 'function_type', 'success', 'environment_id'],
    sync_data_transfer: ['environment_id', 'integration_id', 'connection_id', 'source']
} as const satisfies { [M in UsageMetric]: readonly BreakdownDimensions[M][] };

/** Union of every breakdown dimension across all metrics. */
export type AnyBreakdownDimension = BreakdownDimensions[UsageMetric];

/**
 * Metrics whose data model supports the given dimension. Used by "Apply to all"
 * to fan a breakdown out only to the panels where it's meaningful — e.g.
 * Integration applies to all 7, but Model only to records.
 */
export function metricsSupportingDimension(dimension: AnyBreakdownDimension): UsageMetric[] {
    return (Object.keys(BREAKDOWN_DIMENSIONS) as UsageMetric[]).filter((m) => (BREAKDOWN_DIMENSIONS[m] as readonly string[]).includes(dimension));
}

/** Human-readable label for each dimension, shown in the breakdown dropdown. */
export const DIMENSION_LABELS: Record<AnyBreakdownDimension, string> = {
    integration_id: 'Integration',
    connection_id: 'Connection',
    model: 'Model',
    function_name: 'Function name',
    function_type: 'Function type',
    success: 'Status',
    environment_id: 'Environment',
    source: 'Source'
};

/**
 * Display label for a dimension value. The backend emits `success` as the boolean
 * strings `'true'`/`'false'`, which we show as Success/Failed to match the logs screen,
 * and the `action` function type is shown as tool. Other values are shown verbatim.
 */
export function formatDimensionValue(dimension: AnyBreakdownDimension, value: string): string {
    if (dimension === 'success') {
        if (value === 'true') return 'Success';
        if (value === 'false') return 'Failed';
    }
    if (value === '' && dimension === 'integration_id') return 'No integration';
    if (value === '' && dimension === 'connection_id') return 'No connection';
    if (dimension === 'function_type' && value === 'action') return 'tool';
    if (dimension === 'function_type' && value === 'agent_session') return 'agent session';
    return value;
}

/**
 * Parse a `${metric}.filter` URL value (`<dimension>:<value>`) into its parts. Splits on the
 * FIRST ':' to mirror the backend, so a value containing ':' (e.g. a URL) survives intact.
 * Returns null for malformed input, or for a dimension the metric doesn't support (e.g. a stale
 * deep-link from before the dimension list changed).
 */
export function parseFilterParam(raw: string, allowed: readonly AnyBreakdownDimension[]): { dimension: AnyBreakdownDimension; value: string } | null {
    const colon = raw.indexOf(':');
    if (colon < 1) return null;

    const dimension = raw.slice(0, colon) as AnyBreakdownDimension;
    if (!allowed.includes(dimension)) return null;

    const value = raw.slice(colon + 1);
    const allowsEmpty = dimension === 'integration_id' || dimension === 'connection_id';
    if (value === '' && !allowsEmpty) return null;

    return { dimension, value };
}

/**
 * Dimensions whose values are a small, fully-listed, closed set, so their Filter value pane shows
 * no search box: `environment_id` (a handful of envs), `success` (true/false), `function_type`
 * (sync/action/webhook/…), and data-transfer `source` (a fixed handful). The
 * rest are open, high-cardinality id/name dimensions where server-side search earns its place.
 */
const ENUMERATED_DIMENSIONS = new Set<AnyBreakdownDimension>(['environment_id', 'success', 'function_type', 'source']);

/** Whether the Filter value pane shows a search box for this dimension. */
export function isSearchableDimension(dimension: AnyBreakdownDimension): boolean {
    return !ENUMERATED_DIMENSIONS.has(dimension);
}

/**
 * In-app route for a breakdown series that points to a navigable entity, or `undefined` when the
 * series can't be linked. Only `integration_id` resolves today: its value is the provider config
 * key, which is exactly what the integration page route keys on. `connection_id` is deliberately
 * not linkable yet — the connection route also needs the integration, which the breakdown value
 * doesn't carry (tracked in NAN-6252).
 */
export function breakdownSeriesHref(env: string, dimension: AnyBreakdownDimension, value: string): string | undefined {
    if (dimension === 'integration_id') {
        return `/${env}/integrations/${encodeURIComponent(value)}`;
    }
    return undefined;
}

/**
 * The value to copy for a breakdown series, or `undefined` when the series offers no copy action.
 * Only `connection_id` qualifies: its value is an opaque id you'd paste elsewhere (a lookup, the
 * API, a filter). Other dimensions are either human-readable (model, function name) or tiny enums,
 * where a copy button is clutter — and `integration_id` gets a "go to" link instead.
 */
export function breakdownSeriesCopyValue(dimension: AnyBreakdownDimension, value: string): string | undefined {
    return dimension === 'connection_id' ? value : undefined;
}

/**
 * The breakdown dimension actually sent to the query. Group and filter may target the same
 * dimension — the backend rejects that degenerate split, so the filter wins and the grouping is
 * dropped from the query. (The grouping stays in the URL, so clearing the filter restores it.)
 */
export function resolveBreakdownDimension(
    group: AnyBreakdownDimension | null,
    filter: { dimension: AnyBreakdownDimension } | null
): AnyBreakdownDimension | null {
    return group && filter && group === filter.dimension ? null : group;
}

/** Top-N dimension values requested per breakdown; the long tail collapses into a single 'rest' bucket. */
export const DEFAULT_TOP_N = 10;

/**
 * Earliest month (UTC epoch ms) with ClickHouse granular data; the month picker is
 * floored here while the breakdown view is active. A primitive — not a shared `Date` —
 * so it can't be mutated by reference.
 */
export const EARLIEST_USAGE_MONTH_MS = Date.UTC(2026, 5, 1); // June 2026
