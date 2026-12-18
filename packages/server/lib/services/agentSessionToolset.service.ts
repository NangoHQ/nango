import { functionLookupService, getProvider } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import { listPublicRemoteTools } from './remoteMcp.service.js';

import type { McpServerDiscovery } from './agentSessionMcpDiscovery.service.js';
import type { RemoteMcpTool } from './remoteMcp.service.js';
import type { ToolsetInventoryRow } from '@nangohq/shared';
import type {
    AgentSessionCompiledIntegration,
    AgentSessionCompiledTool,
    AgentSessionCompiledToolset,
    AgentSessionIntegrationPolicy,
    AgentSessionMcpServerStatus,
    AgentSessionMcpToolDefinition,
    AgentSessionPendingMcpServer,
    AgentSessionPinnedTools,
    AgentSessionToolsetCompilationErrorCode,
    AgentSessionToolsetPolicy,
    AgentSessionToolsNotInToolsetPayload,
    AgentSessionUnknownIntegrationsPayload,
    AgentSessionUnknownToolsPayload,
    AgentSessionUnsupportedFunctionTypesPayload,
    ToolTags
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';

const ALLOW_ALL = '*';

export class AgentSessionToolsetCompilationError extends Error {
    public readonly code: AgentSessionToolsetCompilationErrorCode;
    public readonly payload: Record<string, unknown>;

    constructor({ code, message, payload }: { code: AgentSessionToolsetCompilationErrorCode; message: string; payload: Record<string, unknown> }) {
        super(message);
        this.name = 'AgentSessionToolsetCompilationError';
        this.code = code;
        this.payload = payload;
    }
}

/**
 * Evaluates a toolset policy against the functions available on each integration
 * (deployed actions and tools plus catalog actions) and produces the pinned and searchable
 * tool lists the session serves for the rest of its life.
 *
 * An omitted toolset means every integration the tenant resolved a connection for. An explicit
 * `'*'` means every integration in the environment, connected or not, which is the difference
 * between "whatever this tenant has" and "everything we offer".
 *
 * `mcpServers` holds what each connected MCP server listed, and its tools are filtered and pinned by
 * name exactly like deployed actions. An MCP server that is not connected yet keeps its policy, so its
 * tools can be filtered the same way once the agent connects it.
 */
export async function compileToolset({
    environmentId,
    toolset,
    pinnedTools,
    connectedIntegrations,
    mcpServers
}: {
    environmentId: number;
    toolset: AgentSessionToolsetPolicy | undefined;
    pinnedTools: AgentSessionPinnedTools | undefined;
    connectedIntegrations: string[];
    mcpServers?: Map<string, McpServerDiscovery> | undefined;
}): Promise<Result<AgentSessionCompiledToolset, AgentSessionToolsetCompilationError>> {
    const named = namedIntegrations({ toolset, pinnedTools, connectedIntegrations });
    const functions = await functionLookupService.findToolsetInventory({ environmentId, providerConfigKeys: named });

    // Use the same validation, allow/deny rules and pinning as authenticated discovery.
    const servers = new Map(mcpServers);
    const connected = new Set(connectedIntegrations);
    const disconnected = new Map<string, string>();
    for (const row of functions) {
        if (
            !connected.has(row.integration_id) &&
            !servers.has(row.integration_id) &&
            (toolset === ALLOW_ALL || (toolset && Object.hasOwn(toolset, row.integration_id)))
        ) {
            disconnected.set(row.integration_id, row.provider);
        }
    }
    await Promise.all(
        [...disconnected].map(async ([integrationId, provider]) => {
            const tools = await listPublicRemoteTools(provider);
            if (tools) {
                servers.set(integrationId, { status: 'available', tools });
            }
        })
    );

    return compileToolsetFromFunctions({
        toolset,
        pinnedTools,
        connectedIntegrations,
        functions,
        mcpServers: servers,
        hasMcpServer: (provider) => getProvider(provider)?.mcp_endpoint !== undefined
    });
}

/**
 * The integrations a policy could reach a connected MCP server through, so only those are listed.
 */
export function integrationsInScope({
    toolset,
    pinnedTools,
    connectedIntegrations
}: {
    toolset: AgentSessionToolsetPolicy | undefined;
    pinnedTools: AgentSessionPinnedTools | undefined;
    connectedIntegrations: string[];
}): string[] {
    const named = namedIntegrations({ toolset, pinnedTools, connectedIntegrations });

    return named ? connectedIntegrations.filter((integrationId) => named.includes(integrationId)) : connectedIntegrations;
}

/**
 * Works out which integrations the policy covers, rejects every name in it the functions
 * list cannot back, filters each integration's actions through its allow and deny lists, and splits what
 * survives into pinned and searchable. Any rejection fails the whole compilation, so a session
 * is either fully valid or not created at all.
 */
export function compileToolsetFromFunctions({
    toolset,
    pinnedTools,
    connectedIntegrations,
    functions,
    mcpServers,
    hasMcpServer
}: {
    toolset: AgentSessionToolsetPolicy | undefined;
    pinnedTools: AgentSessionPinnedTools | undefined;
    connectedIntegrations: string[];
    functions: ToolsetInventoryRow[];
    mcpServers?: Map<string, McpServerDiscovery> | undefined;
    hasMcpServer?: ((provider: string) => boolean) | undefined;
}): Result<AgentSessionCompiledToolset, AgentSessionToolsetCompilationError> {
    const integrations = groupFunctionsByIntegration(functions);
    addMcpServerTools({ integrations, mcpServers });
    markPendingMcpServers({ integrations, mcpServers, connectedIntegrations, hasMcpServer });

    // Step 1. Resolve which integrations the policy covers.
    const policies = resolvePolicies({ toolset, connectedIntegrations, integrations });
    if (policies.isErr()) {
        return Err(policies.error);
    }

    // Step 2. Fold in the integrations named only by pinned_tools.
    const pinned = new Map(Object.entries(pinnedTools ?? {}).map(([integrationId, tools]) => [integrationId, [...tools]]));
    const unknownIntegrations = [...pinned.keys()].filter((integrationId) => !integrations.has(integrationId));
    if (unknownIntegrations.length > 0) {
        return Err(unknownIntegrationError(unknownIntegrations));
    }

    // Pinning on an integration the toolset never allowed reaches nothing, so it is evaluated
    // against a deny-all policy and comes back out as tool_not_in_toolset.
    for (const integrationId of pinned.keys()) {
        if (!policies.value.has(integrationId)) {
            policies.value.set(integrationId, { allow: [], deny: [] });
        }
    }

    // Step 3. Reject any name the integration does not have.
    const referenced = referencedTools({ policies: policies.value, pinned });
    const rejected = rejectUnusableReferences({ referenced, integrations });
    if (rejected) {
        return Err(rejected);
    }

    // Step 4. Filter each integration's actions through its policy and split them into pinned and searchable.
    const compiled = new Map<string, AgentSessionCompiledIntegration>();
    const notInToolset: { integration_id: string; tool: string }[] = [];

    for (const [integrationId, policy] of policies.value) {
        const integration = integrations.get(integrationId);
        if (!integration) {
            continue;
        }

        const allowed = integration.actions.filter((action) => isAllowed(action.name, policy));
        const pinnedNames = new Set(pinned.get(integrationId) ?? []);

        for (const name of pinnedNames) {
            if (!allowed.some((action) => action.name === name) && !(isUnlistedMcpTool(integration, name) && isAllowed(name, policy))) {
                notInToolset.push({ integration_id: integrationId, tool: name });
            }
        }

        compiled.set(integrationId, {
            provider: integration.provider,
            pinned: allowed.filter((action) => pinnedNames.has(action.name)).map(toCompiledTool),
            searchable: allowed.filter((action) => !pinnedNames.has(action.name)).map(toCompiledTool),
            ...mcpServerState(integration, { status: 'pending', ...policy, pinnedNames: [...pinnedNames] })
        });
    }

    if (notInToolset.length > 0) {
        return Err(toolNotInToolsetError(notInToolset));
    }

    return Ok(Object.fromEntries(compiled));
}

/**
 * Adds what an MCP server listed after the agent connected it mid-session, through the policy kept
 * when the session was created.
 */
export function withDiscoveredMcpTools({
    integration,
    discovery
}: {
    integration: AgentSessionCompiledIntegration;
    discovery: McpServerDiscovery;
}): AgentSessionCompiledIntegration {
    const policy = pendingMcpServerOf(integration);
    if (!policy) {
        return integration;
    }

    if (discovery.status === 'unavailable') {
        return { ...integration, mcpServer: 'unavailable' };
    }

    // The compiled tools are the deployed actions, which keep their name over a server tool.
    const taken = new Set([...integration.pinned, ...integration.searchable].map((tool) => tool.name));
    const pinnedNames = new Set(policy.pinnedNames);
    const allowed = discovery.tools
        .filter((tool) => !taken.has(tool.name) && isAllowed(tool.name, policy))
        .map((tool) => toCompiledTool(toIntegrationTool(tool)));

    return {
        ...integration,
        pinned: [...integration.pinned, ...allowed.filter((tool) => pinnedNames.has(tool.name))],
        searchable: [...integration.searchable, ...allowed.filter((tool) => !pinnedNames.has(tool.name))],
        mcpServer: 'available'
    };
}

export function pendingMcpServerOf(integration: AgentSessionCompiledIntegration): AgentSessionPendingMcpServer | undefined {
    return typeof integration.mcpServer === 'object' ? integration.mcpServer : undefined;
}

/**
 * `pending` is an MCP server that is not connected yet, so like an unavailable one its tools cannot be
 * checked until it is listed.
 */
type IntegrationMcpServerStatus = AgentSessionMcpServerStatus | 'pending';

interface IntegrationTool {
    name: string;
    description: string;
    instructions?: string;
    tags?: ToolTags;
    mcp?: AgentSessionMcpToolDefinition;
}

interface IntegrationFunctions {
    provider: string;
    actions: IntegrationTool[];
    functionTypesByName: Map<string, string>;
    mcpServer?: IntegrationMcpServerStatus;
}

interface ToolReference {
    integrationId: string;
    name: string;
}

/**
 * The integrations a policy could possibly touch, or undefined when it could touch any of them
 * and the whole environment has to be loaded.
 */
function namedIntegrations({
    toolset,
    pinnedTools,
    connectedIntegrations
}: {
    toolset: AgentSessionToolsetPolicy | undefined;
    pinnedTools: AgentSessionPinnedTools | undefined;
    connectedIntegrations: string[];
}): string[] | undefined {
    if (toolset === ALLOW_ALL) {
        return undefined;
    }

    const named = toolset === undefined ? connectedIntegrations : Object.keys(toolset);

    // Pinned integrations are loaded too, so that pinning outside the toolset is reported as
    // unknown rather than passing because the integration was never looked up.
    return [...new Set([...named, ...Object.keys(pinnedTools ?? {})])];
}

function resolvePolicies({
    toolset,
    connectedIntegrations,
    integrations
}: {
    toolset: AgentSessionToolsetPolicy | undefined;
    connectedIntegrations: string[];
    integrations: Map<string, IntegrationFunctions>;
}): Result<Map<string, AgentSessionIntegrationPolicy>, AgentSessionToolsetCompilationError> {
    const allTools: AgentSessionIntegrationPolicy = { allow: ALLOW_ALL, deny: [] };

    if (toolset === ALLOW_ALL) {
        return Ok(new Map([...integrations.keys()].map((integrationId) => [integrationId, allTools])));
    }

    if (toolset === undefined) {
        return Ok(new Map(connectedIntegrations.map((integrationId) => [integrationId, allTools])));
    }

    const unknown = Object.keys(toolset).filter((integrationId) => !integrations.has(integrationId));
    if (unknown.length > 0) {
        return Err(unknownIntegrationError(unknown));
    }

    return Ok(new Map(Object.entries(toolset)));
}

/**
 * Every tool named explicitly anywhere in the policy. Denied names are checked as strictly as
 * allowed ones: a typo in a deny list silently exposes the tool it was meant to keep out.
 */
function referencedTools({ policies, pinned }: { policies: Map<string, AgentSessionIntegrationPolicy>; pinned: Map<string, string[]> }): ToolReference[] {
    const referenced: ToolReference[] = [];

    for (const [integrationId, policy] of policies) {
        const names = [...(policy.allow === ALLOW_ALL ? [] : policy.allow), ...policy.deny, ...(pinned.get(integrationId) ?? [])];
        for (const name of new Set(names)) {
            referenced.push({ integrationId, name });
        }
    }

    return referenced;
}

/**
 * Classifies every named reference against the available functions and returns the error to fail on, or null
 * when all of them are usable.
 *
 * A name that is deployed but is not an action is reported ahead of one that does not exist at
 * all, since the wrong function type is the more specific thing to hand back. A disabled action
 * or tool counts as unknown, because a session cannot serve it either way. A name on an MCP server that
 * could not be listed, or is not connected yet, cannot be checked, so it is let through and simply
 * reaches nothing if the server never lists it.
 */
function rejectUnusableReferences({
    referenced,
    integrations
}: {
    referenced: ToolReference[];
    integrations: Map<string, IntegrationFunctions>;
}): AgentSessionToolsetCompilationError | null {
    const unknown: ToolReference[] = [];
    const unsupported: { integrationId: string; name: string; type: string }[] = [];

    for (const reference of referenced) {
        const integration = integrations.get(reference.integrationId);
        if (integration?.actions.some((action) => action.name === reference.name) || (integration && isUnlistedMcpTool(integration, reference.name))) {
            continue;
        }

        const type = integration?.functionTypesByName.get(reference.name);
        if (type && type !== 'action' && type !== 'tool') {
            unsupported.push({ ...reference, type });
        } else {
            unknown.push(reference);
        }
    }

    if (unsupported.length > 0) {
        return unsupportedFunctionTypeError(unsupported);
    }

    if (unknown.length > 0) {
        return unknownToolError(unknown);
    }

    return null;
}

function isAllowed(name: string, policy: AgentSessionIntegrationPolicy): boolean {
    if (policy.deny.includes(name)) {
        return false;
    }

    return policy.allow === ALLOW_ALL || policy.allow.includes(name);
}

function groupFunctionsByIntegration(functions: ToolsetInventoryRow[]): Map<string, IntegrationFunctions> {
    const integrations = new Map<string, IntegrationFunctions>();

    for (const row of functions) {
        let integration = integrations.get(row.integration_id);
        if (!integration) {
            integration = { provider: row.provider, actions: [], functionTypesByName: new Map() };
            integrations.set(row.integration_id, integration);
        }

        if (row.name === null || row.type === null) {
            continue;
        }

        integration.functionTypesByName.set(row.name, row.type);

        if ((row.type === 'action' || row.type === 'tool') && row.enabled) {
            integration.actions.push({
                name: row.name,
                description: row.description ?? row.name,
                ...(row.instructions && { instructions: row.instructions }),
                ...(row.tags && { tags: row.tags })
            });
        }
    }

    return integrations;
}

/**
 * A deployed action keeps its name when an MCP server lists a tool under the same one, since an
 * account deploying it over the server's tool is the more deliberate choice.
 */
function addMcpServerTools({
    integrations,
    mcpServers
}: {
    integrations: Map<string, IntegrationFunctions>;
    mcpServers: Map<string, McpServerDiscovery> | undefined;
}): void {
    for (const [integrationId, discovery] of mcpServers ?? []) {
        const integration = integrations.get(integrationId);
        if (!integration) {
            continue;
        }

        integration.mcpServer = discovery.status;
        if (discovery.status === 'unavailable') {
            continue;
        }

        for (const tool of discovery.tools) {
            if (integration.actions.some((action) => action.name === tool.name)) {
                continue;
            }

            integration.actions.push(toIntegrationTool(tool));
        }
    }
}

function markPendingMcpServers({
    integrations,
    mcpServers,
    connectedIntegrations,
    hasMcpServer
}: {
    integrations: Map<string, IntegrationFunctions>;
    mcpServers: Map<string, McpServerDiscovery> | undefined;
    connectedIntegrations: string[];
    hasMcpServer: ((provider: string) => boolean) | undefined;
}): void {
    for (const [integrationId, integration] of integrations) {
        if (!mcpServers?.has(integrationId) && !connectedIntegrations.includes(integrationId) && hasMcpServer?.(integration.provider)) {
            integration.mcpServer = 'pending';
        }
    }
}

function mcpServerState(integration: IntegrationFunctions, pending: AgentSessionPendingMcpServer): Pick<AgentSessionCompiledIntegration, 'mcpServer'> {
    if (integration.mcpServer === 'pending') {
        return { mcpServer: pending };
    }

    return integration.mcpServer ? { mcpServer: integration.mcpServer } : {};
}

function isUnlistedMcpTool(integration: IntegrationFunctions, name: string): boolean {
    return (integration.mcpServer === 'unavailable' || integration.mcpServer === 'pending') && !integration.actions.some((action) => action.name === name);
}

function toIntegrationTool(tool: RemoteMcpTool): IntegrationTool {
    return {
        name: tool.name,
        description: tool.description ?? tool.name,
        mcp: { inputSchema: tool.inputSchema, ...(tool.annotations ? { annotations: tool.annotations } : {}) }
    };
}

function toCompiledTool(tool: IntegrationTool): AgentSessionCompiledTool {
    return {
        name: tool.name,
        description: tool.description,
        ...(tool.instructions ? { instructions: tool.instructions } : {}),
        ...(tool.tags ? { tags: tool.tags } : {}),
        ...(tool.mcp ? { mcp: tool.mcp } : {})
    };
}

function unknownIntegrationError(rejected: string[]): AgentSessionToolsetCompilationError {
    const payload: AgentSessionUnknownIntegrationsPayload = { integrations: rejected };

    return new AgentSessionToolsetCompilationError({
        code: 'unknown_integration',
        message: `${rejected.length} ${rejected.length === 1 ? 'integration does' : 'integrations do'} not exist in this environment. Check the integration ids in the toolset.`,
        payload: { ...payload }
    });
}

function unknownToolError(rejected: ToolReference[]): AgentSessionToolsetCompilationError {
    const payload: AgentSessionUnknownToolsPayload = {
        tools: rejected.map((reference) => ({ integration_id: reference.integrationId, tool: reference.name }))
    };

    return new AgentSessionToolsetCompilationError({
        code: 'unknown_tool',
        message: `${rejected.length} ${rejected.length === 1 ? 'tool is' : 'tools are'} not an enabled action, tool or MCP server tool on the integration given. Check the tool names, and that the action or tool is enabled.`,
        payload: { ...payload }
    });
}

function unsupportedFunctionTypeError(rejected: { integrationId: string; name: string; type: string }[]): AgentSessionToolsetCompilationError {
    const payload: AgentSessionUnsupportedFunctionTypesPayload = {
        tools: rejected.map((reference) => ({ integration_id: reference.integrationId, tool: reference.name, type: reference.type }))
    };

    return new AgentSessionToolsetCompilationError({
        code: 'unsupported_function_type',
        message: `${rejected.length} ${rejected.length === 1 ? 'name refers' : 'names refer'} to a function that is not an action or a tool. Only actions and tools can be exposed to a session.`,
        payload: { ...payload }
    });
}

function toolNotInToolsetError(rejected: { integration_id: string; tool: string }[]): AgentSessionToolsetCompilationError {
    const payload: AgentSessionToolsNotInToolsetPayload = { pinned: rejected };

    return new AgentSessionToolsetCompilationError({
        code: 'tool_not_in_toolset',
        message: `${rejected.length} pinned ${rejected.length === 1 ? 'tool is' : 'tools are'} not allowed by the toolset. Pinning controls what the agent sees first, not what it may reach, so allow the tool in the toolset as well.`,
        payload: { ...payload }
    });
}
