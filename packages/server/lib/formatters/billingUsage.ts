import type { ApiBillingUsageMetric, ApiBillingUsageMetrics, BillingUsageMetric, BillingUsageMetrics, UsageMetric } from '@nangohq/types';

const labelMap: Record<UsageMetric, string> = {
    proxy: 'Proxy requests',
    connections: 'Connections',
    function_executions: 'Function runs',
    function_compute_gbms: 'Function time (ms)',
    function_duration_seconds: 'Function runtime (s)',
    function_logs: 'Function logs',
    records: 'Sync records',
    webhook_forwards: 'Webhook forwarding',
    data_transfer: 'Data transfer',
    tool_calls: 'Tool calls',
    sync_duration_seconds: 'Sync compute',
    sync_data_transfer: 'Sync data transfer'
};

export function getMetricLabel(metric: UsageMetric): string {
    return labelMap[metric];
}

export function toApiBillingUsageMetric(usageMetric: BillingUsageMetric | undefined, metricName: UsageMetric): ApiBillingUsageMetric {
    if (!usageMetric) {
        return {
            externalId: '',
            label: getMetricLabel(metricName),
            total: 0,
            usage: [],
            view_mode: 'periodic'
        };
    }

    return {
        ...usageMetric,
        label: getMetricLabel(metricName)
    };
}

export function toApiBillingUsageMetrics(usageMetrics: BillingUsageMetrics): ApiBillingUsageMetrics {
    return {
        connections: toApiBillingUsageMetric(usageMetrics.connections, 'connections'),
        proxy: toApiBillingUsageMetric(usageMetrics.proxy, 'proxy'),
        function_compute_gbms: toApiBillingUsageMetric(usageMetrics.function_compute_gbms, 'function_compute_gbms'),
        function_duration_seconds: toApiBillingUsageMetric(usageMetrics.function_duration_seconds, 'function_duration_seconds'),
        function_executions: toApiBillingUsageMetric(usageMetrics.function_executions, 'function_executions'),
        function_logs: toApiBillingUsageMetric(usageMetrics.function_logs, 'function_logs'),
        records: toApiBillingUsageMetric(usageMetrics.records, 'records'),
        webhook_forwards: toApiBillingUsageMetric(usageMetrics.webhook_forwards, 'webhook_forwards'),
        data_transfer: toApiBillingUsageMetric(usageMetrics.data_transfer, 'data_transfer'),
        tool_calls: toApiBillingUsageMetric(usageMetrics.tool_calls, 'tool_calls'),
        sync_duration_seconds: toApiBillingUsageMetric(usageMetrics.sync_duration_seconds, 'sync_duration_seconds'),
        sync_data_transfer: toApiBillingUsageMetric(usageMetrics.sync_data_transfer, 'sync_data_transfer')
    };
}
