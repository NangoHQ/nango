import type { AuditTrailDataPlaneScope } from '../audit-trail/event.js';
import type { Timestamps } from '../db.js';
import type { FunctionRuntime } from '../runner/runtime.js';

export interface DBPlan extends Timestamps {
    id: number;
    account_id: number;
    name:
        | 'free'
        | 'free-uncapped'
        | 'startup-deal'
        | 'pay-as-you-go'
        | 'starter-v2'
        | 'growth-v2'
        | 'enterprise'
        | 'enterprise-cloud-hosted'
        | 'starter'
        | 'growth'
        | 'starter-legacy'
        | 'scale-legacy'
        | 'growth-legacy';

    // Stripe
    stripe_customer_id: string | null;
    stripe_payment_id: string | null;

    // Orb
    orb_customer_id: string | null;
    orb_subscription_id: string | null;
    orb_future_plan: string | null;
    orb_future_plan_at: Date | null;
    orb_subscribed_at: Date | null;
    /** Null until an Orb webhook or a Billing page load reports it, so it can lag a version change Orb made. */
    orb_plan_version: number | null;
    has_growth_features: boolean;
    growth_features_starts_at: Date | null;
    growth_features_ends_at: Date | null;

    /**
     * Limit the number of total non-deleted connections
     * Set to null to remove limit
     * @default null
     */
    connections_max: number | null;

    /**
     * Limit the number of total non-deleted records
     * Set to null to remove limit
     * @default null
     */
    records_max: number | null;

    /**
     * Limit the number of total proxy requests that can be made in a month
     * Set to null to remove limit
     * @default null
     */
    proxy_max: number | null;

    /** Limit the number of function executions that can be triggered in a month
     * Set to null to remove limit
     * @default null
     */
    function_executions_max: number | null;

    /** Limit the amount of compute time (in gb/ms) that can be used by functions in a month
     * Set to null to remove limit
     * @default null
     */
    function_compute_gbms_max: number | null;

    /** Limit the amount of function runtime (in "started seconds") that can be used in a month
     * Set to null to remove limit
     * @default null
     */
    function_duration_seconds_max: number | null;

    /** Limit the number of webhook forwards that can happen in a month
     * Set to null to remove limit
     * @default null
     */
    webhook_forwards_max: number | null;

    /** Limit the number of log entries in functions that can be created in a month
     * Set to null to remove limit
     * @default null
     */
    function_logs_max: number | null;

    /** Limit the amount of billable data transfer (in bytes) that can be used in a month
     * Set to null to remove limit
     * @default null
     */
    data_transfer_max: number | null;

    /** Limit the number of tool calls that can be made in a month
     * Set to null to remove limit
     * @default null
     */
    tool_calls_max: number | null;

    /** Limit the amount of sync runtime (in "started seconds") that can be used in a month
     * Set to null to remove limit
     * @default null
     */
    sync_duration_seconds_max: number | null;

    /** Limit the amount of billable sync data transfer (in bytes) that can be used in a month
     * Set to null to remove limit
     * @default null
     */
    sync_data_transfer_max: number | null;

    /**
     * Limit the number of environments that can be created
     * @default 2
     */
    environments_max: number;

    /**
     * Limit the number of actions that can be triggered in a month
     * @default 1000
     */
    monthly_actions_max: number | null;

    /**
     * Limit the amount of monthly active records (Records created or updated in a month)
     * @default 5000
     */
    monthly_active_records_max: number | null;

    /**
     * Limit the minimum frequency of a sync
     * Not used yet
     * @default 86400
     */
    sync_frequency_secs_min: number;

    /**
     * Enable or disabled open telemetry export
     * @default false
     */
    has_otel: boolean;

    /**
     * Enable runner telemetry export to persist
     * @default false
     */
    export_runner_telemetry: boolean;

    /**
     * Change the applied rate limit for the public API
     * @default "m"
     */
    api_rate_limit_size: 's' | 'm' | 'l' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl' | '6xl' | '7xl' | '8xl' | '9xl' | '10xl' | '11xl' | '12xl';

    /**
     * Enable or disable webhooks script
     * @default false
     */
    has_webhooks_script: boolean;

    /**
     * Enable or disable webhooks forward
     * @default false
     */
    has_webhooks_forward: boolean;

    /**
     * Enable role-based access control (non-administrator roles)
     * When false, all users/invites must use the default user role
     * @default false
     */
    has_rbac: boolean;

    /**
     * Let API keys be restricted to a list of IP addresses
     * @default false
     */
    has_api_key_ip_allowlist: boolean;

    /**
     * Record control-plane audit trail events
     * @default false
     */
    has_audit_trail_control_plane: boolean;

    /**
     * Let the customer reach their audit trail, through the dashboard, the API and export
     * @default false
     */
    has_audit_trail_access: boolean;

    /**
     * Data-plane events recorded on top of the control plane
     * @default []
     */
    audit_trail_data_plane_scopes: AuditTrailDataPlaneScope[];

    /**
     * Enable or disable the ability to override the docs connect url from the connect session
     * @default false
     */
    can_override_docs_connect_url: boolean;

    /**
     * Enable or disable the ability to customize the connect UI theme
     * @default false
     */
    can_customize_connect_ui_theme: boolean;

    /**
     * Enable or disable the ability to disable the connect UI watermark
     * @default false
     */
    can_disable_connect_ui_watermark: boolean;

    /** Compile, dry-run and deploy functions the customer wrote. Catalog templates don't need it. */
    can_use_custom_code: boolean;

    /** @default true */
    has_overdue_invoices_banner: boolean;

    /**
     * Sync Function Runtime
     * @default "runner"
     */
    sync_function_runtime: FunctionRuntime;

    /**
     * When true, syncs routed to the Lambda fleet require the checkpoints feature or they run on the runner fleet.
     * @default true
     */
    sync_lambda_checkpoint_required: boolean;

    /**
     * Action Function Runtime
     * @default "runner"
     */
    action_function_runtime: FunctionRuntime;

    /**
     * Webhook Function Runtime
     * @default "runner"
     */
    webhook_function_runtime: FunctionRuntime;

    /**
     * On Event Function Runtime
     * @default "runner"
     */
    on_event_function_runtime: FunctionRuntime;

    /**
     * Function Runtime
     * @default "lambda"
     */
    function_runtime: FunctionRuntime;

    /**
     * Enable or disable records autopruning
     * @default true
     */
    has_records_autopruning: boolean;

    /**
     * Records store key for this account
     * @default 'default'
     */
    records_store: 'default' | 'records2';

    /**
     * Limit the number of variants per sync
     * @default 100
     */
    variants_per_sync_max: number;

    /**
     * Override the prefix for the function routing
     * @default null
     */
    fleet_node_routing_override: string | null;

    /**
     * Enable or disable tenant isolation for functions executions
     * @default false
     */
    lambda_tenant_isolation: boolean;
}
