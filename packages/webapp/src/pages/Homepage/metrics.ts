import type { InsightsHistogramEntry, PostInsights, SearchOperationsState, SearchOperationsType } from '@nangohq/types';

export const metricsDays = 14;

export const statuses = ['success', 'failed', 'timeout', 'cancelled', 'running', 'waiting'] as const;
export type MetricsStatus = (typeof statuses)[number];

export const statusLabels: Record<MetricsStatus, string> = {
    success: 'Success',
    failed: 'Failed',
    timeout: 'Timeout',
    cancelled: 'Cancelled',
    running: 'Running',
    waiting: 'Waiting'
};

export type MetricsFeatureKey = 'syncs' | 'tools' | 'proxy' | 'webhooks' | 'forwards' | 'authorizations';

export interface MetricsFeature {
    key: MetricsFeatureKey;
    title: string;
    insightsType: PostInsights['Body']['type'];
    logsType: SearchOperationsType;
    statuses: MetricsStatus[];
    unit: string;
    requiresScripts: boolean;
    setup: { description: string; label: string; href: string; external: boolean };
}

export function getFeatures(env: string): MetricsFeature[] {
    return [
        {
            key: 'syncs',
            title: 'Sync executions',
            insightsType: 'sync:run',
            logsType: 'sync:run',
            statuses: ['success', 'failed', 'timeout', 'cancelled', 'running', 'waiting'],
            unit: 'runs',
            requiresScripts: true,
            setup: {
                description: 'Scheduled syncs that keep your records up to date.',
                label: 'Set up syncs',
                href: 'https://nango.dev/docs/guides/syncs/overview',
                external: true
            }
        },
        {
            key: 'tools',
            title: 'Tool calls',
            insightsType: 'tool',
            logsType: 'tool',
            statuses: ['success', 'failed', 'running'],
            unit: 'calls',
            requiresScripts: true,
            setup: {
                description: 'Actions your agents and apps run through Nango.',
                label: 'Set up actions',
                href: 'https://nango.dev/docs/guides/tools/overview',
                external: true
            }
        },
        {
            key: 'proxy',
            title: 'Proxy requests',
            insightsType: 'proxy',
            logsType: 'proxy',
            statuses: ['success', 'failed'],
            unit: 'requests',
            requiresScripts: false,
            setup: {
                description: 'Requests sent to external APIs through the Nango proxy.',
                label: 'Use the proxy',
                href: 'https://nango.dev/docs/guides/auth/proxy-requests',
                external: true
            }
        },
        {
            key: 'webhooks',
            title: 'Webhooks processed',
            insightsType: 'webhook:incoming',
            logsType: 'webhook:incoming',
            statuses: ['success', 'failed'],
            unit: 'webhooks',
            requiresScripts: true,
            setup: {
                description: 'Webhooks received from external APIs.',
                label: 'Set up webhooks',
                href: 'https://nango.dev/docs/guides/triggers/overview',
                external: true
            }
        },
        {
            key: 'forwards',
            title: 'Webhook forwards',
            insightsType: 'webhook:forward',
            logsType: 'webhook:forward',
            statuses: ['success', 'failed'],
            unit: 'forwards',
            requiresScripts: false,
            setup: {
                description: 'Webhooks Nango forwards to your own endpoint.',
                label: 'Add a webhook URL',
                href: `/${env}/environment-settings/webhooks`,
                external: false
            }
        },
        {
            key: 'authorizations',
            title: 'Authorizations',
            insightsType: 'auth:create_connection',
            logsType: 'auth:create_connection',
            statuses: ['success', 'failed'],
            unit: 'attempts',
            requiresScripts: false,
            setup: {
                description: 'New connections authorized by your users.',
                label: 'Set up Connect',
                href: 'https://nango.dev/docs/guides/auth/setup',
                external: true
            }
        }
    ];
}

export interface MetricsDay {
    key: string;
    date: Date;
    total: number;
    counts: Record<MetricsStatus, number>;
}

export function rangeStart(now: Date): Date {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (metricsDays - 1)));
}

export function rangeEnd(now: Date): Date {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - 1);
}

export function dayEnd(day: Date): Date {
    return new Date(day.getTime() + 86400 * 1000 - 1);
}

export function fillDays(histogram: InsightsHistogramEntry[], now: Date): MetricsDay[] {
    const byKey = new Map(histogram.map((entry) => [entry.key, entry]));
    const start = rangeStart(now);
    return Array.from({ length: metricsDays }, (_, i) => {
        const date = new Date(start.getTime() + i * 86400 * 1000);
        const key = date.toISOString().slice(0, 10);
        const entry = byKey.get(key);
        const counts = Object.fromEntries(statuses.map((status) => [status, entry?.[status] ?? 0])) as Record<MetricsStatus, number>;
        return { key, date, total: entry?.total ?? 0, counts };
    });
}

export interface MetricsSummary {
    total: number;
    counts: Record<MetricsStatus, number>;
    failures: number;
    finished: number;
    busiestDay: MetricsDay | null;
}

export function summarize(days: MetricsDay[]): MetricsSummary {
    const counts = Object.fromEntries(statuses.map((status) => [status, days.reduce((sum, day) => sum + day.counts[status], 0)])) as Record<
        MetricsStatus,
        number
    >;
    let busiestDay: MetricsDay | null = null;
    for (const day of days) {
        if (day.total > 0 && (!busiestDay || day.total > busiestDay.total)) {
            busiestDay = day;
        }
    }
    return {
        total: days.reduce((sum, day) => sum + day.total, 0),
        counts,
        failures: counts.failed + counts.timeout,
        finished: counts.success + counts.failed + counts.timeout + counts.cancelled,
        busiestDay
    };
}

export function formatCount(value: number): string {
    return value.toLocaleString('en-US');
}

export function unitFor(value: number, unit: string): string {
    return value === 1 ? unit.replace(/s$/, '') : unit;
}

export function formatCountWithUnit(value: number, unit: string): string {
    return `${formatCount(value)} ${unitFor(value, unit)}`;
}

export function formatFailureRate(summary: MetricsSummary): string {
    if (summary.finished === 0) {
        return '–';
    }
    if (summary.failures === 0) {
        return '0%';
    }
    if (summary.failures === summary.finished) {
        return '100%';
    }
    const rate = summary.failures / summary.finished;
    if (rate < 0.001) {
        return '<0.1%';
    }
    return `${(rate * 100).toFixed(1)}%`;
}

export function formatSuccessRate(summary: MetricsSummary): string {
    if (summary.finished === 0) {
        return '–';
    }
    if (summary.counts.success === summary.finished) {
        return '100%';
    }
    const rate = summary.counts.success / summary.finished;
    if (rate >= 0.9995) {
        return '>99.9%';
    }
    return `${(rate * 100).toFixed(1)}%`;
}

export function formatFailureLabel(summary: MetricsSummary): string {
    if (summary.failures === 0 || summary.finished === 0) {
        return 'No failures';
    }
    return `${formatFailureRate(summary)} failed`;
}

export function formatDay(date: Date): string {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function formatLongDay(date: Date): string {
    return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

// An expanded card keeps its row, so its collapse button stays under the cursor.
export function gridOrder<T>(cards: T[], isExpanded: (card: T) => boolean): T[] {
    const ordered: T[] = [];
    let waiting: T | null = null;
    for (const card of cards) {
        if (isExpanded(card)) {
            ordered.push(card);
        } else if (waiting) {
            ordered.push(waiting, card);
            waiting = null;
        } else {
            waiting = card;
        }
    }
    if (waiting) {
        ordered.push(waiting);
    }
    return ordered;
}

export function yAxisMax(busiest: number): number {
    if (busiest <= 2) {
        return 2;
    }
    if (busiest < 10) {
        return Math.ceil(busiest / 2) * 2;
    }
    const magnitude = 10 ** Math.floor(Math.log10(busiest));
    for (const factor of [1, 2, 5, 10]) {
        if (factor * magnitude >= busiest) {
            return factor * magnitude;
        }
    }
    return 10 * magnitude;
}

export function visibleStatuses(feature: MetricsFeature, summary: MetricsSummary): MetricsStatus[] {
    return statuses.filter((status) => feature.statuses.includes(status) || summary.counts[status] > 0);
}

export const failureStates = (['failed', 'timeout'] satisfies SearchOperationsState[]).join(',');
