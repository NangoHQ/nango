import type { UsageMetric } from '@nangohq/types';

export interface UsageMetricProperties {
    reset: 'monthly' | 'never';
}

export const usageMetrics: Record<UsageMetric, UsageMetricProperties> = {
    proxy: { reset: 'monthly' },
    connections: { reset: 'never' },
    function_executions: { reset: 'monthly' },
    function_compute_gbms: { reset: 'monthly' }, // Gigabyte/ms
    function_duration_seconds: { reset: 'monthly' },
    records: { reset: 'never' },
    webhook_forwards: { reset: 'monthly' },
    function_logs: { reset: 'monthly' },
    data_transfer: { reset: 'monthly' },
    tool_calls: { reset: 'monthly' },
    sync_duration_seconds: { reset: 'monthly' },
    sync_data_transfer: { reset: 'monthly' }
};
