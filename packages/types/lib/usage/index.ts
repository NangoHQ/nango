export type UsageMetric =
    | 'proxy'
    | 'connections'
    | 'function_executions'
    | 'function_compute_gbms'
    | 'function_duration_seconds'
    | 'records'
    | 'webhook_forwards'
    | 'function_logs'
    | 'data_transfer'
    | 'tool_calls'
    | 'sync_duration_seconds'
    | 'sync_data_transfer';

export interface MetricUsageSummary {
    label: string;
    usage: number;
    limit: number | null;
}
