import { setTimeout } from 'node:timers/promises';

import tracer from 'dd-trace';

import { highCardinalityDimensionsSchema, resolveHighCardinalityDimensions } from './highCardinalityDimensions.js';

export enum Types {
    ACCOUNT_CREATED = 'nango.account.created',

    ACTION_INCOMING_PAYLOAD_SIZE_BYTES = 'nango.action.incoming.payloadSizeBytes',

    CATALOG_CODE_RATE_LIMITED = 'nango.catalog.code.rateLimited',

    AGENT_SIGNUP_CREATED = 'nango.agentSignup.created',
    AGENT_SIGNUP_RATE_LIMITED = 'nango.agentSignup.rateLimited',

    AUTH_SECRET_KEY_HASH_CACHE = 'nango.auth.secretKeyHashCache',
    AUTH_SHADOW_CACHE = 'nango.auth.shadowCache',
    AUTH_CONTEXT_CACHE = 'nango.auth.contextCache',
    AUTH_GET_ENV_BY_AGENT_SESSION = 'nango.auth.getEnvByAgentSession',
    AUTH_GET_ENV_BY_CONNECT_SESSION = 'nango.auth.getEnvByConnectSession',
    AUTH_GET_ENV_BY_SECRET_KEY = 'nango.auth.getEnvBySecretKey',
    AUTH_GET_ENV_BY_SECRET_KEY_SOURCE = 'nango.auth.getEnvBySecretKey.source',
    AUTH_API_KEY_IP_NOT_ALLOWED = 'nango.auth.apiKey.ipNotAllowed',
    AUTH_GET_ENV_BY_CONNECT_SESSION_OR_SECRET_KEY = 'nango.auth.getEnvByConnectSessionOrSecretKey',
    AUTH_GET_ENV_BY_CONNECT_SESSION_OR_PUBLIC_KEY = 'nango.auth.getEnvByConnectSessionOrPublicKey',
    AUTH_WITH_PUBLIC_KEY = 'nango.auth.withPublicKey',
    AUTH_WITH_CONNECT_SESSION = 'nango.auth.withConnectSession',
    AUTH_SESSION = 'nango.auth.session',
    GET_CONNECTION = 'nango.server.getConnection',
    JOBS_DELETE_SYNCS_DATA = 'nango.jobs.cron.deleteSyncsData',
    JOBS_DELETE_SYNCS_DATA_DELETES = 'nango.jobs.cron.deleteSyncsData.deletes',
    JOBS_DELETE_SYNCS_DATA_JOBS = 'nango.jobs.cron.deleteSyncsData.jobs',
    JOBS_DELETE_SYNCS_DATA_RECORDS = 'nango.jobs.cron.deleteSyncsData.records',
    JOBS_DELETE_SYNCS_DATA_SCHEDULES = 'nango.jobs.cron.deleteSyncsData.schedules',
    JOBS_DELETE_OLD_DATA = 'nango.jobs.cron.deleteOldData',
    LOGS_LOG = 'nango.logs.log',

    MFA_VERIFY_SUCCESS = 'nango.mfa.verify.success',
    MFA_VERIFY_FAILURE = 'nango.mfa.verify.failure',
    MFA_LOGIN_REFUSED = 'nango.mfa.login.refused',
    KVSTORE_SLIDING_WINDOW_USAGE = 'nango.kvstore.sliding_window.usage',
    KVSTORE_SLIDING_WINDOW_FAIL_OPEN = 'nango.kvstore.sliding_window.fail_open',
    BILLED_RECORDS_COUNT = 'nango.billed.records.count',
    MONTHLY_ACTIVE_RECORDS_COUNT = 'nango.monthly.active.records.count',
    PERSIST_RECORDS_COUNT = 'nango.persist.records.count',
    PERSIST_RECORDS_SIZE_IN_BYTES = 'nango.persist.records.sizeInBytes',
    PERSIST_RECORDS_MODIFIED_COUNT = 'nango.persist.records.modified.count',
    PERSIST_RECORDS_MODIFIED_SIZE_IN_BYTES = 'nango.persist.records.modified.sizeInBytes',
    PERSIST_WRITE_QUEUE_WAIT_MS = 'nango.persist.write_queue.wait_ms',
    PERSIST_WRITE_QUEUE_TIMEOUT = 'nango.persist.write_queue.timeout',
    PERSIST_WRITE_QUEUE_PENDING = 'nango.persist.write_queue.pending',
    PERSIST_WRITE_QUEUE_KEYS = 'nango.persist.write_queue.keys',
    PERSIST_WRITE_QUEUE_FULL = 'nango.persist.write_queue.full',

    POST_CONNECTION_SUCCESS = 'nango.postConnection.success',
    POST_CONNECTION_FAILURE = 'nango.postConnection.failure',
    PRE_CONNECTION_DELETION_SUCCESS = 'nango.preConnectionDeletion.success',
    PRE_CONNECTION_DELETION_FAILURE = 'nango.preConnectionDeletion.failure',

    PROXY = 'nango.server.proxyCall',
    PROXY_SUCCESS = 'nango.server.proxy.success',
    PROXY_FAILURE = 'nango.server.proxy.failure',
    DATA_TRANSFER = 'nango.dataTransfer',
    PROXY_REDIRECT = 'nango.server.proxy.redirect',
    PROXY_BASE_URL_OVERRIDE_DENIED = 'nango.server.proxy.baseUrlOverrideDenied',

    CRON_MANAGE_GROWTH_ADDON = 'nango.server.cron.manageGrowthAddon',
    GROWTH_ADDON_CORRUPTED_STATE_COUNT = 'nango.server.growthAddon.corrupted.count',

    CRON_REFRESH_CONNECTIONS = 'nango.server.cron.refreshConnections',
    CRON_REFRESH_CONNECTIONS_FAILED = 'nango.server.cron.refreshConnections.failed',
    CRON_REFRESH_CONNECTIONS_SUCCESS = 'nango.server.cron.refreshConnections.success',
    CRON_LAMBDA_KEEP_WARM = 'nango.server.cron.lambdaKeepWarm',
    REFRESH_CONNECTIONS_FAILED = 'nango.server.refreshConnections.failed',
    REFRESH_CONNECTIONS_SUCCESS = 'nango.server.refreshConnections.success',
    REFRESH_CONNECTIONS_FRESH = 'nango.server.refreshConnections.fresh',
    REFRESH_CONNECTIONS_UNKNOWN = 'nango.server.refreshConnections.unknown',

    RUNNER_SDK = 'nango.runner.sdk',
    RUNNER_INVALID_SYNCS_RECORDS = 'nango.runner.invalidSyncsRecords',
    RUNNER_MEMORY_USAGE = 'nango.runner.memoryUsage',
    RUNNER_INLINE_FUNCTION_DURATION_MS = 'nango.runner.inlineFunction.duration_ms',
    PROVIDERS_FETCH_DURATION_MS = 'nango.providers.fetch.duration_ms',

    FUNCTION_EXECUTIONS = 'nango.jobs.function.executions',
    FUNCTION_DURATION_MS = 'nango.jobs.function.duration_ms',

    WEBHOOK_INCOMING_RECEIVED = 'nango.webhook.incoming.received',
    WEBHOOK_INCOMING_RATE_LIMITED = 'nango.webhook.incoming.rateLimited',
    WEBHOOK_INCOMING_SKIPPED = 'nango.webhook.incoming.skipped',
    WEBHOOK_INCOMING_UNVERIFIED = 'nango.webhook.incoming.unverified',
    WEBHOOK_INCOMING_FORWARDED_SUCCESS = 'nango.webhook.incoming.forwarded.success',
    WEBHOOK_INCOMING_FORWARDED_FAILED = 'nango.webhook.incoming.forwarded.failed',
    WEBHOOK_OUTGOING_SUCCESS = 'nango.webhook.outgoing.success',
    WEBHOOK_OUTGOING_FAILED = 'nango.webhook.outgoing.failed',
    WEBHOOK_DELIVERY_SUCCESS = 'nango.webhook.delivery.success',
    WEBHOOK_DELIVERY_FAILED = 'nango.webhook.delivery.failed',
    WEBHOOK_DELIVERY_QUEUED = 'nango.webhook.delivery.queued',
    WEBHOOK_DELIVERY_OLDEST_DUE_SECONDS = 'nango.webhook.delivery.oldest_due_seconds',
    WEBHOOK_DELIVERY_LAG_MS = 'nango.webhook.delivery.lag_ms',
    WEBHOOK_ASYNC_ACTION_SUCCESS = 'nango.webhook.async_action.success',
    WEBHOOK_ASYNC_ACTION_FAILED = 'nango.webhook.async_action.failed',
    WEBHOOK_INCOMING_PAYLOAD_SIZE_BYTES = 'nango.webhook.incoming.payloadSizeBytes',
    WEBHOOK_REQUEST_SIZE_IN_BYTES = 'nango.webhook.request.sizeInBytes',
    WEBHOOK_RESPONSE_SIZE_IN_BYTES = 'nango.webhook.response.sizeInBytes',
    WEBHOOK_DIRECT_TRIGGER_SUCCESS = 'nango.webhook.direct_trigger.success',
    WEBHOOK_DEDUPE_DISPATCHED = 'nango.webhook.dedupe.dispatched',
    WEBHOOK_DEDUPE_SUPPRESSED = 'nango.webhook.dedupe.suppressed',

    WEBHOOK_DISPATCH_PUBLISH_SUCCESS = 'nango.webhook.dispatch_queue.publish.success',
    WEBHOOK_DISPATCH_PUBLISH_FAILURE = 'nango.webhook.dispatch_queue.publish.failure',
    WEBHOOK_DISPATCH_BYPASS_OVERSIZE = 'nango.webhook.dispatch_queue.bypass_oversize',
    WEBHOOK_DISPATCH_LARGE_FANOUT = 'nango.webhook.dispatch_queue.large_fanout',
    // Consume outcome, tagged result=success|failure|rate_limited|throttle_deferred|task_cap.
    WEBHOOK_DISPATCH_CONSUME = 'nango.webhook.dispatch_queue.consume',
    // Messages dropped without being scheduled, tagged reason=poison_pill|stale.
    WEBHOOK_DISPATCH_DROPPED = 'nango.webhook.dispatch_queue.dropped',
    WEBHOOK_DISPATCH_DWELL_MS = 'nango.webhook.dispatch_queue.dwell_ms',
    WEBHOOK_DISPATCH_BATCH_SIZE = 'nango.webhook.dispatch_queue.batch_size',
    WEBHOOK_DISPATCH_THROTTLE_MS = 'nango.webhook.dispatch_queue.throttle_ms',

    ORCH_TASKS_CREATED = 'nango.orch.tasks.created',
    ORCH_TASKS_DEBOUNCED = 'nango.orch.tasks.debounced',
    ORCH_TASKS_DROPPED = 'nango.orch.tasks.dropped',
    ORCH_TASKS_REJECTED = 'nango.orch.tasks.rejected',
    ORCH_TASKS_STARTED = 'nango.orch.tasks.started',
    ORCH_TASKS_SUCCEEDED = 'nango.orch.tasks.succeeded',
    ORCH_TASKS_FAILED = 'nango.orch.tasks.failed',
    ORCH_TASKS_EXPIRED = 'nango.orch.tasks.expired',
    ORCH_TASKS_CANCELLED = 'nango.orch.tasks.cancelled',
    ORCH_QUEUE_BACKPRESSURE = 'nango.orch.queue.backpressure',
    ORCH_CONCURRENCY_ACTIVE = 'nango.orch.concurrency.active',
    ORCH_CONCURRENCY_SAMPLING_DURATION_MS = 'nango.orch.concurrency.sampling.duration_ms',
    ORCH_TASKS_DEQUEUED = 'nango.orch.tasks.dequeued',

    TASKS_ENQUEUED = 'nango.tasks.enqueued',
    TASKS_RETRIED = 'nango.tasks.retried',
    TASKS_STARTED = 'nango.tasks.started',
    TASKS_SUCCEEDED = 'nango.tasks.succeeded',
    TASKS_FAILED = 'nango.tasks.failed',
    TASKS_EXPIRED = 'nango.tasks.expired',
    TASKS_CANCELLED = 'nango.tasks.cancelled',
    TASKS_DROPPED = 'nango.tasks.dropped',
    TASKS_HANDLER_DURATION = 'nango.tasks.handler.duration',
    TASKS_QUEUE_DEPTH = 'nango.tasks.queue.depth',

    API_REQUEST_CONTENT_LENGTH = 'nango.api.request.content_length',
    DEPRECATED_V1_ENDPOINT_USED = 'nango.server.deprecated.v1.used',

    DEPRECATED_PUBLIC_ENDPOINT_USED = 'nango.server.deprecated.public.used',
    DEPRECATED_API_KEY_SCOPE_USED = 'nango.server.deprecated.apiKeyScope.used',

    AUTH_SUCCESS = 'nango.server.auth.success',
    AUTH_FAILURE = 'nango.server.auth.failure',

    SLACK_NOTIFICATION_SUCCESS = 'nango.slack.notification.success',
    SLACK_NOTIFICATION_FAILURE = 'nango.slack.notification.failure',

    GET_RECORDS_COUNT = 'nango.server.getRecords.count',
    GET_RECORDS_SIZE_IN_BYTES = 'nango.server.getRecords.sizeInBytes',
    GET_RECORDS_RESPONSE_SIZE_BYTES = 'nango.server.getRecords.responseSizeBytes',

    CONNECTIONS_COUNT = 'nango.connections.count',
    CONNECTIONS_SEARCH_PARAM_USED = 'nango.server.connections.searchParamUsed',

    RECORDS_TOTAL_COUNT = 'nango.records.total.count',
    RECORDS_TOTAL_SIZE_IN_BYTES = 'nango.records.total.sizeInBytes',
    RECORDS_BUDGET_TRUNCATE = 'nango.records.budgetTruncate',

    CRON_PERSIST_ACCOUNT_USAGE = 'nango.server.cron.persistAccountUsage',

    DEPLOY_INCOMING_PAYLOAD_SIZE_BYTES = 'nango.server.deploy.incoming.payloadSizeBytes',
    DEPLOY_SECURITY_SCAN = 'nango.server.deploy.security.scan',

    EGRESS_BYTES = 'nango.server.egress.bytes',

    ACTION_CALLED_BY_MCP_SERVER = 'nango.mcp.called.action',
    MCP_TOOL_CALLS = 'nango.mcp.tool_calls',
    MCP_CLIENT_ID_METHOD = 'nango.mcp.client_id_method',

    AGENT_PLAYGROUND_MODEL_ERROR = 'nango.agentPlayground.modelError',

    AGENT_SESSION_RESULTS_STORED = 'nango.agentSession.results.stored',
    AGENT_SESSION_RESULT_SIZE_BYTES = 'nango.agentSession.results.size_bytes',

    BILLING_USAGE_CACHE = 'nango.billing.usage.cache',
    BILLING_USAGE_ORB_MS = 'nango.billing.usage.orb.ms',
    BILLING_USAGE_ORB_ERRORS = 'nango.billing.usage.orb.errors',
    BILLING_PERIOD_COSTS_UNATTRIBUTED = 'nango.billing.period_costs.unattributed',
    BILLING_USAGE_CLICKHOUSE_BATCHER_INGEST_DURATION_MS = 'nango.billing.usage.clickhouse.batcher.ingest.duration_ms',
    BILLING_USAGE_CLICKHOUSE_BATCHER_INGEST_RESULT = 'nango.billing.usage.clickhouse.batcher.ingest.result',
    BILLING_USAGE_CLICKHOUSE_BATCHER_RETRY = 'nango.billing.usage.clickhouse.batcher.retry',
    BILLING_USAGE_CLICKHOUSE_QUERY_DURATION_MS = 'nango.billing.usage.clickhouse.query.duration_ms',
    BILLING_USAGE_CLICKHOUSE_TOP_DIMENSION_VALUES_DURATION_MS = 'nango.billing.usage.clickhouse.top_dimension_values.duration_ms',
    BILLING_USAGE_CLICKHOUSE_S3_EXPORT_FILE_RESULT = 'nango.billing.usage.clickhouse.s3_export.file.result',
    BILLING_USAGE_CLICKHOUSE_S3_EXPORT_RUN_RESULT = 'nango.billing.usage.clickhouse.s3_export.run.result',
    BILLING_USAGE_CLICKHOUSE_S3_EXPORT_DURATION_MS = 'nango.billing.usage.clickhouse.s3_export.duration_ms',
    BILLING_USAGE_CLICKHOUSE_S3_EXPORT_ROWS = 'nango.billing.usage.clickhouse.s3_export.rows',
    BILLING_USAGE_TRACKER_CALLS = 'nango.billing.usage.tracker.calls',
    BILLING_EVENTS_S3_DLQ_FILES = 'nango.billing.events.s3.dlq.files',
    BILLING_EVENTS_S3_DLQ_MONITOR_RUN_RESULT = 'nango.billing.events.s3.dlq.monitor.run.result',

    USAGE_IS_CAPPED = 'nango.capping.isCapped',

    PUBSUB_PUBLISH = 'nango.pubsub.publish',

    AUTH_CALLBACK_STATE_COOKIE = 'nango.server.auth.callback.state_cookie',
    AUTH_CONNECT_SESSION_BROWSER_BINDING = 'nango.server.auth.connect_session.browser_binding',

    AUDIT_EVENT_ENRICHMENT_FAILED = 'nango.audit.event.enrichment.failed',
    AUDIT_EVENT_RECORDED = 'nango.audit.event.recorded',
    AUDIT_EVENT_DROPPED = 'nango.audit.event.dropped',
    AUDIT_CLICKHOUSE_INGEST_RESULT = 'nango.audit.clickhouse.ingest.result',
    AUDIT_CONSUMER_BATCH_SIZE = 'nango.audit.consumer.batch.size',
    AUDIT_CONSUMER_REJECTED = 'nango.audit.consumer.rejected',

    SELF_HOSTING_CLICKHOUSE_INSERT_ROWS = 'nango.self_hosting.clickhouse.insert.rows',
    SELF_HOSTING_CLICKHOUSE_INSERT_RESULT = 'nango.self_hosting.clickhouse.insert.result',
    SELF_HOSTING_INSTALLATIONS = 'nango.self_hosting.installations',
    SELF_HOSTING_INSTALLATION_LAST_SEEN_HOURS = 'nango.self_hosting.installation.last_seen_hours',
    SELF_HOSTING_LICENSE_EXPIRES_IN_DAYS = 'nango.self_hosting.license.expires_in_days',

    FEATURE_FLAGS_CLIENT_UNAVAILABLE = 'nango.feature_flags.client.unavailable',
    FEATURE_FLAGS_CLIENT_RECONNECTED = 'nango.feature_flags.client.reconnected',
    FEATURE_FLAGS_EVALUATED = 'nango.feature_flags.evaluated'
}

class AlwaysSent {
    constructor(readonly value: string | number) {}
}

/**
 * Sends a high-cardinality dimension on this metric whatever NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS says.
 */
export function alwaysSend(value: string | number): AlwaysSent {
    return new AlwaysSent(value);
}

type Dimensions = Record<string, string | number | AlwaysSent> | undefined;

let highCardinalityConfig: ReadonlyMap<string, boolean> | undefined;

/**
 * The high-cardinality dimensions and whether each is sent, read from the env vars on first use.
 * An invalid value falls back to the defaults, which send none of them; startup validation reports it.
 */
function highCardinalityDimensions(): ReadonlyMap<string, boolean> {
    if (!highCardinalityConfig) {
        const parsed = highCardinalityDimensionsSchema.safeParse(process.env['NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS']);
        highCardinalityConfig = resolveHighCardinalityDimensions({
            overrides: parsed.success ? parsed.data : {},
            includeProviderConfigKey: process.env['NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY']?.toLowerCase() === 'true'
        });
    }
    return highCardinalityConfig;
}

/**
 * Drops each high-cardinality dimension that is switched off, unless the caller wrapped it in alwaysSend().
 */
export function applyDimensionPolicy(dimensions?: Dimensions): Record<string, string | number> {
    const out: Record<string, string | number> = {};
    if (!dimensions) {
        return out;
    }
    const config = highCardinalityDimensions();
    for (const [key, value] of Object.entries(dimensions)) {
        if (value instanceof AlwaysSent) {
            out[key] = value.value;
        } else if (config.get(key) !== false) {
            out[key] = value;
        }
    }
    return out;
}

export function increment(metricName: Types, value = 1, dimensions?: Dimensions): void {
    if (value === 0) {
        return;
    }
    tracer.dogstatsd.increment(metricName, value, applyDimensionPolicy(dimensions));
}

export function decrement(metricName: Types, value = 1, dimensions?: Dimensions): void {
    if (value === 0) {
        return;
    }
    tracer.dogstatsd.decrement(metricName, value, applyDimensionPolicy(dimensions));
}

export function gauge(metricName: Types, value?: number, dimensions?: Dimensions): void {
    tracer.dogstatsd.gauge(metricName, value ?? 1, applyDimensionPolicy(dimensions));
}

export function histogram(metricName: Types, value: number): void {
    tracer.dogstatsd.histogram(metricName, value);
}

export function duration(metricName: Types, value: number, dimensions?: Dimensions): void {
    tracer.dogstatsd.distribution(metricName, value, applyDimensionPolicy(dimensions));
}

export function distribution(metricName: Types, value: number, dimensions?: Dimensions): void {
    tracer.dogstatsd.distribution(metricName, value, applyDimensionPolicy(dimensions));
}

const FLUSH_SETTLE_MS = 100;

export async function flush(): Promise<void> {
    tracer.dogstatsd.flush();
    await setTimeout(FLUSH_SETTLE_MS);
}

export function time<F extends (...args: unknown[]) => unknown>(metricName: Types, func: F, dimensions?: Dimensions): F {
    const computeDuration = (start: [number, number]) => {
        const durationComponents = process.hrtime(start);
        const seconds = durationComponents[0];
        const nanoseconds = durationComponents[1];
        const total = seconds * 1000 + nanoseconds / 1e6;

        duration(metricName, total, dimensions);
    };

    // This function should handle both async/sync function
    // So it try/catch regular execution and use .then() for async
    // @ts-expect-error can't fix this
    return function wrapped(...args: any) {
        const start = process.hrtime();

        try {
            const res = func(...args) as any;
            if (typeof res === 'object' && res && res[Symbol.toStringTag] === 'Promise') {
                return res.then(
                    (v: unknown) => {
                        computeDuration(start);
                        return v;
                    },
                    (err: unknown) => {
                        computeDuration(start);
                        throw err;
                    }
                );
            }

            return res;
        } catch (err) {
            computeDuration(start);
            throw err;
        }
    };
}
