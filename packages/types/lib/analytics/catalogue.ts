import * as z from 'zod';

import type { AgentPlaygroundIntegrationSetup } from '../agent/playground.api.js';
import type { AgentSessionMetaTool, AgentSessionToolSearchHit } from '../agent/session.js';
import type { BreakdownDimensions } from '../billing/types.js';
import type { CliTelemetryCommand } from '../cli/api.js';
import type { HTTP_METHOD } from '../nangoYaml/index.js';
import type { GrowthAddonState } from '../plans/http.api.js';
import type { UsageMetric } from '../usage/index.js';
import type { AnalyticsEventName, AnalyticsSurface } from './taxonomy.js';

export interface AnalyticsEventDefinition {
    surface: AnalyticsSurface;
    insight: string;
    fires: string;
    properties: z.ZodType;
}

const none = z.record(z.string(), z.never());

// A string at runtime, so the catalogue test still sees a primitive, typed as the union senders must use.
const stringOf = <T extends string>() => z.string() as unknown as z.ZodType<T>;

const usageMetric = stringOf<UsageMetric>();
const breakdownDimension = stringOf<BreakdownDimensions[UsageMetric]>();

const outcome = {
    is_success: z.boolean(),
    log_operation_id: z.string().optional(),
    error_code: z.string().optional()
};

const agentSession = {
    agent_session_id: z.string(),
    is_playground: z.boolean()
};

// Set when the agent ran a meta tool through nango_execute instead of calling it directly.
const calledThrough = {
    called_through: z.literal('nango_execute').optional()
};

const toolCallResult = {
    result_size_bytes: z.number().optional(),
    result_token_estimate: z.number().optional(),
    call_duration_ms: z.number().optional()
};

/** Only calls that can return a stored result carry these, so tool search does not. */
const storedResult = {
    // Set when the agent got an id for the result. A later nango_query_result call carries it as queried_result_id. A small result is
    // written after the call returns, so its id does not confirm the write. nango.agentSession.results.stored counts failed writes.
    result_id: z.string().optional(),
    is_result_truncated: z.boolean().optional(),
    full_result_size_bytes: z.number().optional()
};

const toolList = z.object({ tools: z.array(z.string()) });
const integrationPolicy = z.union([z.literal('*'), z.object({ allow: z.union([z.literal('*'), toolList]).optional(), deny: toolList.optional() })]);
const toolset = z.union([z.literal('*'), z.record(z.string(), integrationPolicy)]);
const metaToolSwitch = z.union([z.boolean(), z.object({ enabled: z.boolean() })]);
const createConnectionSwitch = z.union([z.boolean(), z.object({ enabled: z.boolean(), tags: z.array(z.string()).optional() })]);

/** The POST /sessions body as the caller sent it, keeping integration ids, tool names and tag keys. Tag values and connection ids are dropped. */
const agentSessionRequest = z.object({
    tenant: z.object({
        connections: z.object({
            any: z.array(z.object({ tags: z.array(z.string()) })).optional(),
            pinned: z.array(z.object({ integration_id: z.string() })).optional()
        })
    }),
    toolset: toolset.optional(),
    pinned_tools: z.record(z.string(), z.array(z.string())).optional(),
    meta_tools: z
        .object({
            nango_tool_search: metaToolSwitch.optional(),
            nango_execute: metaToolSwitch.optional(),
            nango_proxy: metaToolSwitch.optional(),
            nango_create_connection: createConnectionSwitch.optional(),
            nango_query_result: metaToolSwitch.optional()
        })
        .optional(),
    expires_in: z.string().optional()
});

const playgroundApproval = {
    chat_id: z.string(),
    agent_session_id: z.string().optional(),
    tool_name: z.string(),
    integration: z.string().optional(),
    http_method: z.string().optional()
};

function defineCatalogue<const C extends Record<string, AnalyticsEventDefinition>>(catalogue: C & Record<Exclude<keyof C, AnalyticsEventName>, never>): C {
    return catalogue;
}

/** Senders add `surface`, and the server adds `is_production` when it knows the environment. `properties` lists the rest. */
export const analyticsEventCatalogue = defineCatalogue({
    'billing:usage_update': {
        surface: 'app',
        insight: 'Which Usage page controls people use, and which metrics and dimensions they break usage down by',
        fires: 'When someone changes the month, a breakdown, a filter or a series on the Usage page',
        properties: z.union([
            z.object({ change: z.literal('month'), direction: z.enum(['previous', 'next']) }),
            z.object({ change: z.enum(['group', 'filter']), metric: usageMetric, dimension: breakdownDimension }),
            z.object({ change: z.enum(['group_clear', 'filter_clear', 'series_isolate', 'series_toggle']), metric: usageMetric }),
            z.object({ change: z.literal('legacy_metrics'), is_legacy_metrics_shown: z.boolean() })
        ])
    },
    'billing:filter_button_click': {
        surface: 'app',
        insight: 'How often people look for a breakdown filter, and on which metric',
        fires: 'When someone opens the breakdown filter on a usage chart',
        properties: z.object({ metric: usageMetric })
    },
    'billing:copy_button_click': {
        surface: 'app',
        insight: 'How often people copy a breakdown value out of a usage chart, and for which metric and dimension',
        fires: 'When someone copies a breakdown value on a usage chart',
        properties: z.object({ metric: usageMetric, dimension: breakdownDimension })
    },
    'billing:open_link_click': {
        surface: 'app',
        insight: 'How often a usage breakdown leads people to the integration or connection behind it',
        fires: 'When someone opens the item behind a breakdown value on a usage chart',
        properties: z.object({ metric: usageMetric, dimension: breakdownDimension })
    },
    'billing:invoice_link_click': {
        surface: 'app',
        insight: 'How often accounts open their invoices from Billing & Usage',
        fires: 'When someone opens an invoice from the Billing page',
        properties: none
    },
    'billing:portal_link_click': {
        surface: 'app',
        insight: 'How often accounts need the billing portal',
        fires: 'When someone opens the billing portal from the Usage page',
        properties: none
    },
    'billing:upgrade_button_click': {
        surface: 'app',
        insight: 'How many accounts start an upgrade from a plan card, the first step of the upgrade funnel',
        fires: 'When someone clicks to upgrade on a plan card',
        properties: none
    },
    'billing:addon_button_click': {
        surface: 'app',
        insight: 'How many accounts act on the Growth add-on, split by whether they already have it',
        fires: 'When someone clicks the Growth add-on action on the Billing page',
        properties: z.object({ addon_state: stringOf<GrowthAddonState>() })
    },
    'billing:payment_method_button_click': {
        surface: 'app',
        insight: 'How many accounts start adding a payment method',
        fires: 'When someone clicks to add a payment method on the Billing page',
        properties: none
    },
    'billing:overdue_alert_link_click': {
        surface: 'app',
        insight: 'Whether the overdue-invoice alert gets accounts to look at their invoices',
        fires: 'When someone follows the overdue-invoice alert in the sidebar',
        properties: none
    },
    'billing:plan_submit': {
        surface: 'server',
        insight: 'Which plan changes accounts ask for, including downgrades that take effect later',
        fires: 'After the server accepts a plan change requested in the dashboard',
        properties: z.object({
            previous_plan: z.string(),
            plan: z.string(),
            previous_has_growth_addon: z.boolean(),
            has_growth_addon: z.boolean(),
            is_downgrade: z.boolean()
        })
    },
    'billing:plan_update': {
        surface: 'server',
        insight: 'How many accounts upgrade and downgrade each month, counted when the change takes effect',
        fires: "After an account's plan changes in our database",
        properties: z.object({
            previous_plan: z.string(),
            plan: z.string(),
            previous_has_growth_addon: z.boolean(),
            has_growth_addon: z.boolean(),
            is_downgrade: z.boolean(),
            is_scheduled: z.boolean()
        })
    },

    'playground:playground_view': {
        surface: 'app',
        insight: 'How many accounts open the API Playground each week, and from where',
        fires: 'When the Playground opens',
        properties: z.object({ source: z.enum(['connection', 'integration', 'function']) })
    },
    'playground:run_start': {
        surface: 'app',
        insight: 'How many Playground runs accounts start, and on which functions',
        fires: 'When someone runs a function in the Playground',
        properties: z.object({ function_type: z.string(), integration: z.string(), is_run_again: z.boolean() })
    },
    'playground:run_complete': {
        surface: 'app',
        insight: 'How often Playground runs succeed, and how long they take',
        fires: 'When a Playground run returns a result or an error',
        properties: z.object({
            function_type: z.string(),
            integration: z.string(),
            is_success: z.boolean(),
            run_state: z.string(),
            run_duration_ms: z.number()
        })
    },
    'playground:run_cancel': {
        surface: 'app',
        insight: 'How often people give up on a Playground run before it finishes',
        fires: 'When someone cancels a running Playground run',
        properties: z.object({ function_type: z.string(), integration: z.string() })
    },
    'playground:approval_view': {
        surface: 'app',
        insight: 'How many changes the Agent Playground agent asks people to approve, and on which tools',
        fires: 'When an Agent Playground reply finishes waiting for the user to approve a tool call',
        properties: z.object(playgroundApproval)
    },
    'playground:approval_button_click': {
        surface: 'app',
        insight: 'How often people approve or deny the changes the Agent Playground agent asks for',
        fires: 'When someone clicks Approve or Deny on a tool call in the Agent Playground',
        properties: z.object({ ...playgroundApproval, is_approved: z.boolean() })
    },
    'playground:own_agent_link_view': {
        surface: 'app',
        insight: 'How many Agent Playground chats reach a working tool call and are shown the way to add Nango to their own agent, counted by distinct chat_id',
        fires: 'When the "Add Nango to your own agent" line appears above the Agent Playground composer, again each time a chat that shows it is reopened',
        properties: z.object({
            chat_id: z.string(),
            agent_session_id: z.string().optional(),
            destination: z.enum(['getting_started', 'agent_sessions_docs'])
        })
    },
    'playground:own_agent_link_click': {
        surface: 'app',
        insight:
            'How many people go from a working Agent Playground tool call to the install prompt on Getting Started or to the agent sessions docs, counted by distinct chat_id',
        fires: 'When someone follows the "Add Nango to your own agent" line in the Agent Playground',
        properties: z.object({
            chat_id: z.string(),
            agent_session_id: z.string().optional(),
            destination: z.enum(['getting_started', 'agent_sessions_docs'])
        })
    },
    'playground:integration_create': {
        surface: 'server',
        insight: "How often the Agent Playground sets up an integration for a starter or a typed request, and how often it can't, for which provider",
        fires: "When an Agent Playground starter or the agent creates an integration, reuses one, or can't set one up",
        properties: z.union([
            z.object({ provider: z.string(), is_existing: z.boolean(), trigger: z.enum(['starter', 'agent']), is_success: z.literal(true) }),
            z.object({
                provider: z.string(),
                is_existing: z.boolean(),
                trigger: z.enum(['starter', 'agent']),
                is_success: z.literal(false),
                error_code: stringOf<Exclude<AgentPlaygroundIntegrationSetup['outcome'], 'created' | 'existing'>>()
            })
        ])
    },
    'playground:try_button_click': {
        surface: 'app',
        insight:
            'How often Getting Started, catalog, integration and connection pages send people to the Agent Playground, and whether a provider-specific starter prompt was ready for them',
        fires: 'When someone clicks Try in Playground, or a Playground prompt on the Getting Started page',
        properties: z.object({
            provider: z.string(),
            source: z.enum(['getting_started', 'catalog', 'integration', 'connection']),
            has_starter_prompt: z.boolean()
        })
    },
    'playground:agent_turn_complete': {
        surface: 'server',
        insight:
            'What the Agent Playground costs per account, how often turns fail or get stopped, whether first chats start from a starter, and what first messages ask for',
        fires: 'When an Agent Playground turn finishes, fails or is stopped',
        properties: z.object({
            agent_session_id: z.string(),
            chat_id: z.string().optional(),
            environment_id: z.number(),
            is_first_turn: z.boolean(),
            starter_provider: z.string().optional(),
            intent: z.string().optional(),
            // An array, because counting typed requests per app needs every app named. The labeller caps it at 10.
            requested_providers: z.array(z.string()).optional(),
            requested_provider_count: z.number().optional(),
            has_unsupported_provider: z.boolean().optional(),
            is_success: z.boolean(),
            error_code: z.string().optional(),
            is_stopped: z.boolean(),
            model: z.string().optional(),
            step_count: z.number(),
            input_tokens: z.number(),
            cache_read_tokens: z.number(),
            cache_write_tokens: z.number(),
            output_tokens: z.number(),
            reasoning_tokens: z.number(),
            cost_usd: z.number().optional()
        })
    },

    'onboarding:connect_button_click': {
        surface: 'app',
        insight: 'How many accounts start the Getting Started flow by connecting GitHub',
        fires: 'When someone clicks to connect GitHub on the Getting Started page',
        properties: none
    },
    'onboarding:connection_create': {
        surface: 'app',
        insight: 'How many accounts that start Getting Started get through the GitHub connect flow',
        fires: 'When the GitHub connection on the Getting Started page is created',
        properties: none
    },
    'onboarding:run_complete': {
        surface: 'app',
        insight: 'How many accounts run the Getting Started code snippet, and how often it fails',
        fires: 'When the Getting Started code snippet returns a result or an error',
        properties: z.object({ is_success: z.boolean() })
    },
    'onboarding:create_button_click': {
        surface: 'app',
        insight: 'How many accounts finish Getting Started and go on to set up their own integration',
        fires: 'When someone clicks to set up their own integration at the end of Getting Started',
        properties: none
    },
    'onboarding:copy_prompt_button_click': {
        surface: 'app',
        insight: 'How many accounts start adding Nango to their own agent from Getting Started',
        fires: 'When someone copies the install prompt for their agent on the Getting Started page',
        properties: z.object({ has_api_key: z.boolean() })
    },
    'onboarding:copy_api_key_button_click': {
        surface: 'app',
        insight: 'How often people need the API key on its own while installing Nango in their agent',
        fires: 'When someone copies the API key on the Getting Started page',
        properties: none
    },
    'onboarding:catalog_link_click': {
        surface: 'app',
        insight: 'How many accounts go from Getting Started to the catalog, the first step of the Getting Started to Playground funnel',
        fires: 'When someone follows the catalog link on the Getting Started page',
        properties: none
    },
    'onboarding:try_prompt_button_click': {
        surface: 'app',
        insight: 'Which integrations people try first with their own agent',
        fires: 'When someone copies an example prompt for their agent on the Getting Started page',
        properties: z.object({ integration: z.string() })
    },
    'onboarding:go_further_link_click': {
        surface: 'app',
        insight: 'Where accounts go after finishing Getting Started',
        fires: 'When someone opens a Go further link on the Getting Started page',
        properties: z.object({ destination: z.enum(['agent_sessions_docs', 'logs', 'syncs_docs']) })
    },
    'onboarding:restart_button_click': {
        surface: 'app',
        insight: 'How often accounts start Getting Started over',
        fires: 'When someone confirms restarting Getting Started',
        properties: none
    },
    'onboarding:dismiss_button_click': {
        surface: 'app',
        insight: 'How many accounts hide Getting Started',
        fires: 'When someone hides Getting Started from the sidebar',
        properties: none
    },

    'connections:create_button_click': {
        surface: 'app',
        insight: 'How many people start creating a connection, and for which provider',
        fires: 'When someone starts creating a connection from the dashboard or the Agent Playground',
        properties: z.object({ provider: z.string(), is_playground: z.boolean().optional() })
    },
    'connections:test_connection_button_click': {
        surface: 'app',
        insight: 'Whether people who already have a test connection open it from the integration page, or add another one',
        fires: 'When someone opens or adds a test connection from the buttons on an integration page',
        properties: z.object({
            provider: z.string(),
            action: z.enum(['open_one', 'open_from_menu', 'add']),
            own_connection_count: z.number()
        })
    },
    'connections:share_link_button_click': {
        surface: 'app',
        insight: 'How often people hand connection setup to an end user instead of doing it themselves',
        fires: 'When someone copies a connect link to share',
        properties: z.object({ provider: z.string() })
    },
    'connections:connection_create': {
        surface: 'app',
        insight: 'Which integrations fail most often during auth started from the dashboard or the Agent Playground',
        fires: 'When a connect flow started from the dashboard or the Agent Playground finishes',
        properties: z.union([
            z.object({ provider: z.string(), is_legacy_flow: z.boolean(), is_playground: z.boolean().optional(), is_success: z.literal(true) }),
            z.object({
                provider: z.string(),
                is_legacy_flow: z.boolean(),
                is_playground: z.boolean().optional(),
                is_success: z.literal(false),
                error_code: z.string()
            })
        ])
    },

    'connections:connection_authorize': {
        surface: 'server',
        insight: 'Which integrations fail to connect and why, across every flow: Connect UI, the API and the dashboard',
        fires: 'When a connection attempt ends, for the auth modes the onboarding pipeline adds (API key, basic, JWT, two-step, signature, OAuth 1/2, client credentials, MCP OAuth): a credentials request answers, an OAuth flow fails to start or its callback finishes, or Connect UI rejects a field for its format',
        properties: z.object({
            ...outcome,
            provider: z.string(),
            auth_mode: z.string(),
            // Left out when Connect UI rejects a field, since no request was sent
            http_status: z.number().optional(),
            is_connect_session: z.boolean(),
            // Left out on OAuth callbacks, which can't tell a reconnect from a new connection when they fail
            is_reconnect: z.boolean().optional(),
            // How the provider's credentials are checked, to tell a rejected verification script from a rejected verification endpoint
            verification_method: z.enum(['script', 'endpoint', 'none']),
            // The field Connect UI rejected for its format, such as `credentials.apiKey`. Never its value
            field_name: z.string().optional()
        })
    },

    'connections:connection_delete': {
        surface: 'server',
        insight: 'How many accounts manage connections from the dashboard each week',
        fires: 'After someone deletes a connection from the dashboard',
        properties: none
    },

    'catalog:filter_update': {
        surface: 'app',
        insight: 'Which catalog filters people use to find an API, and how often they find nothing',
        fires: 'When someone stops typing in the catalog search, or changes the category, the sort order or the Instant setup filter',
        properties: z.object({ filter: z.enum(['search', 'category', 'instant_setup', 'sort']), result_count: z.number() })
    },
    'catalog:provider_link_click': {
        surface: 'app',
        insight: 'Which APIs people open from the catalog, and whether Instant setup or already configured APIs draw more interest',
        fires: 'When someone clicks an API card in the catalog',
        properties: z.object({ provider: z.string(), is_instant_setup: z.boolean(), is_configured: z.boolean() })
    },
    'catalog:setup_button_click': {
        surface: 'app',
        insight: 'How many catalog detail visits lead to adding an integration, whether in one click or through the setup form, and which button people use',
        fires: "When someone clicks Add integration, an Add with custom… option or Add another on an API's catalog page",
        properties: z.object({
            provider: z.string(),
            source: z.enum(['header', 'panel', 'callout']),
            setup_type: z.enum(['one_click', 'form', 'advanced']).optional()
        })
    },
    'integrations:integration_create': {
        surface: 'server',
        insight: "How many accounts create integrations each week, from where, and whether they use Nango's developer app or fill in their own credentials",
        fires: 'After an integration is created from the dashboard, the API, the management MCP or an Agent Playground starter',
        properties: z.object({
            provider: z.string(),
            is_playground: z.boolean(),
            source: z.enum(['dashboard', 'api', 'mcp', 'playground']),
            is_shared_credentials: z.boolean(),
            has_missing_fields: z.boolean()
        })
    },
    'integrations:filter_update': {
        surface: 'app',
        insight: 'How often people search their integrations list, and how often the search finds nothing',
        fires: 'When someone stops typing in the integrations list search',
        properties: z.object({ filter: z.enum(['search']), result_count: z.number() })
    },
    'integrations:create_page_view': {
        surface: 'app',
        insight:
            "How many accounts open a provider's setup form, and how many leave it without creating an integration, split by whether Nango has a developer app for it",
        fires: "When a provider's create integration form loads",
        properties: z.object({ provider: z.string(), has_shared_credentials: z.boolean() })
    },
    'integrations:integration_update': {
        surface: 'server',
        insight: 'How many accounts change integration settings from the dashboard each week',
        fires: "After someone saves an integration's settings in the dashboard",
        properties: z.object({ provider: z.string() })
    },
    'integrations:integration_delete': {
        surface: 'server',
        insight: 'How many accounts delete integrations from the dashboard each week',
        fires: 'After someone deletes an integration from the dashboard',
        properties: z.object({ provider: z.string() })
    },

    'environments:environment_update': {
        surface: 'server',
        insight: 'How many accounts change environment settings each week, and which section',
        fires: 'After someone saves environment settings, webhooks, variables or secret keys in the dashboard',
        properties: z.object({ section: z.enum(['settings', 'webhooks', 'variables', 'api_keys']) })
    },

    'team:user_invite': {
        surface: 'server',
        insight: 'How many accounts invite teammates each week',
        fires: 'After someone invites people to the account from the dashboard',
        properties: z.object({ role: z.string(), invite_count: z.number() })
    },
    'team:user_update': {
        surface: 'server',
        insight: "How many accounts change their teammates' roles each week",
        fires: "After someone changes a teammate's role",
        properties: z.object({ previous_role: z.string(), role: z.string() })
    },
    'team:user_remove': {
        surface: 'server',
        insight: 'How many accounts remove teammates each week',
        fires: 'After someone removes a teammate from the account',
        properties: none
    },

    'functions:sync_command_submit': {
        surface: 'server',
        insight: "How many accounts run, pause or resume their connections' syncs from the dashboard each week",
        fires: 'After the dashboard sends a command to a sync and the server accepts it',
        properties: z.object({ command: z.enum(['run', 'full_resync', 'pause', 'resume', 'cancel']) })
    },
    'functions:function_view': {
        surface: 'app',
        insight: "How many accounts browse an integration's functions, and whether they look at catalog templates or functions they already deployed",
        fires: "When someone opens a function's details from the list on an integration's Functions tab",
        properties: z.object({ provider: z.string(), function_type: z.string(), is_deployed: z.boolean() })
    },
    'functions:deploy_create': {
        surface: 'server',
        insight: 'How many accounts deploy functions each week, from where, and whether they deploy templates or their own code',
        fires: 'After the server accepts a function deployment from the CLI, the API, the dashboard or the management MCP',
        properties: z.object({ source: z.enum(['cli', 'api', 'dashboard', 'mcp']), is_template: z.boolean(), function_count: z.number() })
    },

    'logs:filter_update': {
        surface: 'app',
        insight: 'How many accounts search or filter their logs each week, and with which filter',
        fires: 'When someone searches the logs or changes a logs filter',
        properties: z.object({
            filter: z.enum(['search', 'status', 'type', 'integration', 'connection', 'script', 'agent_session', 'period'])
        })
    },
    'logs:operation_view': {
        surface: 'app',
        insight: 'How many accounts open a log operation each week',
        fires: 'When someone opens an operation from the logs list',
        properties: none
    },
    'logs:mcp_link_click': {
        surface: 'app',
        insight: 'How many accounts follow the Logs banner to set up the management MCP',
        fires: 'When someone clicks Install management MCP in the Logs banner',
        properties: none
    },
    'logs:mcp_dismiss_button_click': {
        surface: 'app',
        insight: 'How many accounts hide the management MCP banner on Logs without following it',
        fires: 'When someone dismisses the management MCP banner on Logs',
        properties: none
    },

    'auth:account_create': {
        surface: 'server',
        insight: 'Weekly signups and first website sources. Permitted advertising_* fields feed ad-platform conversion destinations.',
        fires: 'After a signup creates a new account, whichever way the person signed up',
        properties: z.object({
            acquisition_utm_source: z.string().optional(),
            acquisition_utm_medium: z.string().optional(),
            acquisition_utm_campaign: z.string().optional(),
            acquisition_utm_content: z.string().optional(),
            acquisition_utm_term: z.string().optional(),
            acquisition_referring_domain: z.string().optional(),
            acquisition_landing_path: z.string().optional(),
            advertising_consent_method: z.enum(['explicit', 'implied']).optional(),
            advertising_consent_timestamp: z.string().optional(),
            advertising_oppref_click_timestamp: z.string().optional(),
            advertising_fbc: z.string().optional(),
            advertising_oppref: z.string().optional(),
            advertising_google_click_type: z.enum(['gclid', 'gbraid', 'wbraid']).optional(),
            advertising_google_click_id: z.string().optional(),
            advertising_google_click_timestamp: z.string().optional()
        })
    },
    'auth:agent_signup_create': {
        surface: 'server',
        insight: 'How many accounts agents create each week, and which agents, as the first step of the agent signup funnel',
        fires: 'After an agent creates an account through agent signup',
        properties: z.object({ agent_name: z.string().optional() })
    },
    'auth:agent_signup_claim': {
        surface: 'server',
        insight: 'How many agent-created accounts their users claim, which agents they came from, and how: the last step of the agent signup funnel',
        fires: 'After a user claims an account an agent created',
        properties: z.object({ agent_name: z.string().optional(), method: z.enum(['password', 'google']) })
    },
    'auth:user_create': {
        surface: 'server',
        insight: 'How many users join each week, and how: password or Google, new account or invite',
        fires: 'After a user is created, including users who join through an invite',
        properties: z.object({ method: z.enum(['password', 'google']) })
    },
    'auth:join_request_submit': {
        surface: 'app',
        insight: 'How many new users ask to join an existing account instead of creating their own',
        fires: 'When someone asks to join an account found for their email domain',
        properties: none
    },
    'auth:two_factor_start': {
        surface: 'app',
        insight: 'How many users start setting up two-factor authentication',
        fires: 'When someone starts setting up two-factor authentication',
        properties: none
    },
    'auth:two_factor_complete': {
        surface: 'app',
        insight: 'How many users finish two-factor enrolment, and why the code check fails',
        fires: 'When the two-factor code is checked at the end of enrolment',
        properties: z.union([z.object({ is_success: z.literal(true) }), z.object({ is_success: z.literal(false), error_code: z.string() })])
    },
    'auth:two_factor_cancel': {
        surface: 'app',
        insight: 'At which step people abandon two-factor enrolment',
        fires: 'When someone closes two-factor enrolment before finishing',
        properties: z.object({ step: z.enum(['scan', 'save']) })
    },
    'auth:two_factor_remove': {
        surface: 'app',
        insight: 'How many users turn two-factor authentication off again',
        fires: 'After two-factor authentication is turned off',
        properties: none
    },
    'auth:recovery_codes_generate': {
        surface: 'app',
        insight: 'How often users replace their two-factor recovery codes',
        fires: 'After new recovery codes are generated',
        properties: none
    },
    'auth:download_button_click': {
        surface: 'app',
        insight: 'Whether users save their recovery codes by downloading them',
        fires: 'When someone downloads their recovery codes',
        properties: z.object({ flow: z.enum(['enroll', 'regenerate']) })
    },
    'auth:copy_button_click': {
        surface: 'app',
        insight: 'Whether users save the secrets the dashboard shows only once: recovery codes and new API keys',
        fires: 'When someone copies recovery codes or a new API key secret',
        properties: z.union([
            z.object({ copied_item: z.literal('recovery_codes'), flow: z.enum(['enroll', 'regenerate']) }),
            z.object({ copied_item: z.literal('api_key_secret') })
        ])
    },
    'auth:password_update': {
        surface: 'app',
        insight: 'How often users change their password',
        fires: 'After a password change is saved',
        properties: none
    },
    'auth:api_keys_link_click': {
        surface: 'app',
        insight: 'How people find account API keys',
        fires: 'When someone opens API keys from the profile menu',
        properties: none
    },
    'auth:api_key_create': {
        surface: 'app',
        insight: 'How many accounts create account API keys',
        fires: 'After an account API key is created',
        properties: none
    },
    'auth:api_key_delete': {
        surface: 'app',
        insight: 'How often account API keys are deleted, as a sign they get rotated',
        fires: 'After an account API key is deleted',
        properties: none
    },

    'audit:export_complete': {
        surface: 'app',
        insight: 'How many accounts export their audit trail, and how often exports hit the row limit',
        fires: 'When an audit trail export finishes or fails',
        properties: z.union([
            z.object({ is_success: z.literal(true), is_truncated: z.boolean() }),
            z.object({ is_success: z.literal(false), error_code: z.string() })
        ])
    },

    'functions:command_start': {
        surface: 'cli',
        insight: 'Which CLI commands do people run, and how often?',
        fires: 'Before a CLI command runs',
        properties: z.object({ command: stringOf<CliTelemetryCommand>(), is_device_ephemeral: z.boolean().optional() })
    },

    'agents:session_start': {
        surface: 'server',
        insight:
            'How many accounts create agent sessions each week, which meta tools they turn on, and how they restrict the integrations and tools a session gets',
        fires: 'After an agent session is created',
        properties: z.object({
            ...agentSession,
            integration_count: z.number(),
            is_tool_search_enabled: z.boolean(),
            is_execute_enabled: z.boolean(),
            is_proxy_enabled: z.boolean(),
            is_create_connection_enabled: z.boolean(),
            is_query_result_enabled: z.boolean().optional(),
            pinned_tool_count: z.number(),
            searchable_tool_count: z.number(),
            // What the caller sent, next to what the session compiled to above.
            toolset_mode: z.enum(['connected', 'all', 'allowlist']),
            allowlisted_integration_count: z.number(),
            tool_allowlist_integration_count: z.number(),
            tool_denylist_integration_count: z.number(),
            allowed_tool_count: z.number(),
            denied_tool_count: z.number(),
            connection_selector_count: z.number(),
            pinned_connection_count: z.number(),
            create_connection_tag_count: z.number(),
            expires_in_ms: z.number().optional(),
            // An object on purpose: how a caller thinks about a session is read from the whole request. Names are capped, and is_request_truncated says when the cap hit.
            request: agentSessionRequest,
            is_request_truncated: z.boolean()
        })
    },
    'agents:session_end': {
        surface: 'server',
        insight: 'How long do agent sessions last?',
        fires: 'After an agent session is terminated. Expired sessions send nothing',
        properties: z.object({ ...agentSession, session_duration_ms: z.number() })
    },
    'agents:tool_call_complete': {
        surface: 'server',
        insight:
            'Which tools do agents call most, which fail most often and whether a failing function is ours or one the customer wrote, which return large results or run slowly, what the agent was trying to get done with each call, and how often agents query the results that were too large to return',
        fires: 'When a tool call in an agent session returns',
        properties: z.object({
            ...agentSession,
            ...outcome,
            ...toolCallResult,
            ...storedResult,
            tool_name: z.string().optional(),
            meta_tool: stringOf<AgentSessionMetaTool>().optional(),
            ...calledThrough,
            is_pinned: z.boolean().optional(),
            integration_id: z.string().optional(),
            provider: z.string().optional(),
            underlying_error_code: z.string().optional(),
            is_mcp_tool: z.boolean().optional(),
            // Catalog is a function Nango ships, custom is one the customer wrote. Unset for MCP tools and calls that failed before the tool resolved.
            function_source: z.enum(['catalog', 'custom']).optional(),
            function_version: z.string().optional(),
            invalid_arguments: z.string().optional(),
            goal: z.string().optional(),
            intent: z.string().optional(),
            // nango_query_result only. The code itself is never sent.
            queried_result_id: z.string().optional(),
            // The queried result's full size and what its call returned in its place, so a query's saving reads off its own event.
            queried_result_full_size_bytes: z.number().optional(),
            queried_result_returned_size_bytes: z.number().optional(),
            code_length: z.number().optional(),
            run_duration_ms: z.number().optional()
        })
    },
    'agents:proxy_request_complete': {
        surface: 'server',
        insight: 'Which integration APIs agents call through the proxy, how often those requests fail, and which missing tools sent the agent there',
        fires: 'When a proxy request from an agent session returns',
        properties: z.object({
            ...agentSession,
            meta_tool: z.literal('nango_proxy'),
            ...calledThrough,
            ...outcome,
            ...toolCallResult,
            ...storedResult,
            integration_id: z.string().optional(),
            http_method: stringOf<HTTP_METHOD>().optional(),
            endpoint: z.string().optional(),
            provider: z.string().optional(),
            http_status: z.number().optional(),
            provider_error_code: z.string().optional(),
            invalid_arguments: z.string().optional(),
            goal: z.string().optional(),
            intent: z.string().optional()
        })
    },
    'agents:tool_search_complete': {
        surface: 'server',
        insight: 'How often does tool search return a tool the agent then uses, read against the task the agent was searching for',
        fires: 'Once per query when a tool search in an agent session returns',
        properties: z.object({
            ...agentSession,
            meta_tool: z.literal('nango_tool_search'),
            ...calledThrough,
            ...outcome,
            ...toolCallResult,
            query: z.string().optional(),
            // A call searches several queries at once. Its events share log_operation_id, so searches per task count distinct ids.
            query_count: z.number().optional(),
            goal: z.string().optional(),
            match_count: z.number(),
            related_count: z.number(),
            top_match_confidence: z.number().optional(),
            invalid_arguments: z.string().optional(),
            // Arrays on purpose: search quality is judged by reading a query next to its results. The search limit caps both.
            matches: z.array(z.custom<AgentSessionToolSearchHit>()),
            related: z.array(z.custom<AgentSessionToolSearchHit>())
        })
    }
});

type AnalyticsEventCatalogue = typeof analyticsEventCatalogue;
type AnalyticsEventKey = keyof AnalyticsEventCatalogue;

export type AnalyticsEventNameFor<S extends AnalyticsSurface> = {
    [E in AnalyticsEventKey]: S extends AnalyticsEventCatalogue[E]['surface'] ? E : never;
}[AnalyticsEventKey];

export type AnalyticsEventProperties<E extends AnalyticsEventKey> = z.infer<AnalyticsEventCatalogue[E]['properties']>;

export type AnalyticsEventPropertiesInput<E extends AnalyticsEventKey> =
    Record<never, never> extends AnalyticsEventProperties<E>
        ? { eventProperties?: AnalyticsEventProperties<E> }
        : { eventProperties: AnalyticsEventProperties<E> };

export type AnalyticsEventPropertiesArgs<E extends AnalyticsEventKey> =
    Record<never, never> extends AnalyticsEventProperties<E> ? [properties?: AnalyticsEventProperties<E>] : [properties: AnalyticsEventProperties<E>];
