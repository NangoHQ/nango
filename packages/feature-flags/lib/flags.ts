import type { FeatureFlagsClient } from './client.js';

/**
 * Typed facade over the generic OpenFeature client: one named method per flag
 * Nango evaluates, so call sites read `getFlags().isOAuthStateCookieEnforced(accountId)`
 * instead of repeating the flag key, context shape, and default everywhere.
 *
 * Add a method here when you add a flag, the method owns the context mapping
 * (targeting key, properties) and the default so it can't drift across call sites.
 *
 * Separate words in flag keys with dashes, never underscores: the env provider can't
 * tell the two apart.
 *
 * The default applies only when the provider has no value for the flag (self-hosted
 * without a provider, or a missing toggle). New features default to `false`; deprecations
 * default to `true` so the old behavior keeps working until the code is removed, while
 * Unleash restricts it on cloud.
 */
export function buildFlags(client: FeatureFlagsClient) {
    return {
        /**
         * Whether OAuth callbacks missing the state cookie should be rejected for this account.
         * Default `false`
         */
        isOAuthStateCookieEnforced(accountUuid: string) {
            // targetingKey drives gradual-rollout stickiness (same account => same bucket);
            // accountUuid is exposed as a property so strategies can allow/exclude specific accounts.
            return client.isEnabled('oauth-state-cookie-enforcement', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Whether connect session tokens must be presented by the browser that received the
         * `browser_binding_token` cookie, so a token leaked or shared by one user cannot be used
         * by another browser to create a connection attributed to the first user.
         * Default `false`
         */
        isConnectSessionBrowserBindingEnabled(accountUuid: string) {
            return client.isEnabled('connect-session-browser-binding', { targetingKey: accountUuid, accountUuid }, false);
        },
        isAttioWebhookDedupeEnabled(accountUuid: string) {
            return client.isEnabled('attio-webhook-dedupe', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Whether persist queues record writes for the same connection and model before they reach the records DB.
         * Default `false`.
         */
        isPersistWriteQueueEnabled(accountUuid: string) {
            return client.isEnabled('persist-write-queue', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Sets Datadog manual.keep on action execution traces for this environment,
         * raising ingestion priority during stall investigations. Default `false`.
         */
        shouldKeepActionTrace(environmentId: number) {
            return client.isEnabled('action-trace-manual-keep', { targetingKey: String(environmentId), environmentId }, false);
        },
        /**
         * Whether to send sync completion webhooks for this environment and provider.
         * Default `true`.
         */
        shouldSendSyncCompletedWebhook(environmentId: number, providerConfigKey: string) {
            return client.isEnabled(
                'sync-completion-webhook-for-webhook-operation',
                {
                    targetingKey: `${environmentId}:${providerConfigKey}`,
                    environmentId,
                    providerConfigKey
                },
                true
            );
        },
        /** Whether the Gmail webhook can be unverified. */
        allowUnauthorizedGmailWebhook(accountUuid: string) {
            return client.isEnabled('allow-unauthorized-gmail-webhook', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Whether GitHub App webhooks without an `x-hub-signature-256` header can be processed for
         * this account. Escape hatch for apps set up without the derived webhook secret.
         * Default `false`.
         */
        allowUnauthorizedGithubAppWebhook(accountUuid: string) {
            return client.isEnabled('allow-unauthorized-github-app-webhook', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Whether Salesforce webhooks can be processed without the Nango webhook secret for this account.
         * Escape hatch for Apex triggers installed before the secret was required. Default `false`.
         */
        allowUnauthorizedSalesforceWebhook(accountUuid: string) {
            return client.isEnabled('allow-unauthorized-salesforce-webhook', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Whether Microsoft Teams webhooks without a valid Bot Framework token can be processed for this account.
         * Escape hatch while the unverified metric shows who would break. Default `false`.
         */
        allowUnauthorizedMicrosoftTeamsWebhook(accountUuid: string) {
            return client.isEnabled('allow-unauthorized-microsoft-teams-webhook', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Whether every action is listed and run as enabled for this account.
         * Catalog actions are included, and a deployed action is treated as enabled
         * even when `_nango_sync_configs.enabled` is false. Default `false`.
         */
        hasCatalogTools(accountUuid: string) {
            return client.isEnabled('tools-catalog', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Whether Airtable webhooks that cannot be verified, because the connection does not store the
         * webhook's `macSecretBase64`, can be processed for this account. Default `false`.
         */
        allowUnauthorizedAirtableWebhook(accountUuid: string) {
            return client.isEnabled('allow-unauthorized-airtable-webhook', { targetingKey: accountUuid, accountUuid }, false);
        },
        /** Whether this account can assign environment roles. Default `false`. */
        hasEnvironmentRoles(accountUuid: string) {
            return client.isEnabled('environment-roles', { targetingKey: accountUuid, accountUuid }, false);
        },
        isAgentPlaygroundEnabled(accountUuid: string) {
            return client.isEnabled('agent-playground', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Whether this account can create agent sessions with `nango_query_result`. Without it the setting
         * is rejected as an unknown meta tool. Default `false`.
         */
        isAgentSessionRunCodeEnabled(accountUuid: string) {
            return client.isEnabled('agent-session-run-code', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Whether the deprecated `search` query param on GET /connections is still honored for this
         * account. Deprecation: default `true`; on cloud, Unleash restricts it to an allowlist.
         */
        isConnectionsSearchParamEnabled(accountUuid: string) {
            return client.isEnabled('connections-search-param', { targetingKey: accountUuid, accountUuid }, true);
        },
        /**
         * Whether the deprecated `/v1/*` passthrough (legacy custom endpoint routing for syncs and
         * actions) is still reachable for this account. Deprecation: default `true`; on cloud,
         * Unleash restricts it to an allowlist.
         */
        isV1PassthroughEnabled(accountUuid: string) {
            return client.isEnabled('v1-passthrough', { targetingKey: accountUuid, accountUuid }, true);
        },
        /**
         * Whether this account can still create connections with its deprecated public key.
         * Deprecation: default `true`; on cloud, Unleash turns it off per account.
         */
        isPublicKeyConnectionAllowed(accountUuid: string) {
            return client.isEnabled('allow-public-key-connection', { targetingKey: accountUuid, accountUuid }, true);
        },
        /**
         * Whether the legacy Connection MCP server is available for this account.
         */
        isConnectionMcpEnabled(accountUuid: string) {
            return client.isEnabled('connection-mcp', { targetingKey: accountUuid, accountUuid }, true);
        },
        /**
         * Whether GitHub App connections can carry their own app `private_key` and `webhook_secret`.
         * Temporary workaround for BYOA GitHub Apps. Default `false`.
         */
        isGithubAppConnectionCredentialsEnabled() {
            return client.isEnabled('github-app-connection-credentials', {}, false);
        },
        /**
         * Whether the "connection created" and "connection deleted" webhooks of this account are written with the
         * connection change and retried for 24 hours, instead of sent once by the request. Default `false`.
         */
        isAtLeastOnceWebhooksEnabled(accountUuid: string) {
            return client.isEnabled('at-least-once-webhooks', { targetingKey: accountUuid, accountUuid }, false);
        },
        /**
         * Whether writes also go to the ClickHouse cluster named by `CLICKHOUSE_MIRROR_URL`. Global. Default `true`;
         * turning it off is the kill switch, no deploy needed.
         */
        isClickhouseMirrorEnabled() {
            return client.isEnabled('clickhouse-mirror-writes', {}, true);
        }
    };
}

export type Flags = ReturnType<typeof buildFlags>;
