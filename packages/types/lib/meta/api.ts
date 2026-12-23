import type { SignupAcquisition } from '../account/acquisition.js';
import type { ApiEndpoint, ApiError } from '../api.js';
import type { DBEnvironment } from '../environment/db.js';

export type ApiEnvironmentSummary = Pick<DBEnvironment, 'id' | 'account_id' | 'name' | 'is_production'>;

export type AccountGroupProperties = SignupAcquisition & {
    name?: string;
    plan?: string;
    created_date?: string;
    is_internal?: boolean;
    discovery_source?: string;
};

export type AgentPlaygroundAvailability = 'enabled' | 'not_available' | 'not_set_up';

export type EnvironmentRolesAvailability = 'enabled' | 'not_available';

export type ApiKeyIpAllowlistAvailability = 'enabled' | 'not_available';

export type ProxyBaseUrlOverrideAvailability = 'enabled' | 'disabled_by_instance';

export type CustomCodeAvailability = 'enabled' | 'not_available';

export type GetMeta = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'GET';
    Path: '/api/v1/meta';
    Querystring: { env: string };
    Error: ApiError<'user_not_found'>;
    Success: {
        data: {
            environments: ApiEnvironmentSummary[];
            version: string;
            baseUrl: string;
            debugMode: boolean;
            /** Getting started was hidden for the whole account */
            gettingStartedDismissed: boolean;
            // Whether this account can reach its own trail; gates the dashboard UI.
            auditTrail: boolean;
            // Whether actions are always enabled. Gates the actions status column.
            toolsCatalog: boolean;
            accountGroup: AccountGroupProperties;
            agentPlayground: AgentPlaygroundAvailability;
            environmentRoles: EnvironmentRolesAvailability;
            apiKeyIpAllowlist: ApiKeyIpAllowlistAvailability;
            /** Instance-wide setting. An environment can still turn overrides off for itself. */
            proxyBaseUrlOverride: ProxyBaseUrlOverrideAvailability;
            customCode: CustomCodeAvailability;
            hasBaa: boolean;
        };
    };
}>;
