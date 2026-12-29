import type { ToolTags } from '../function/tool.js';

/**
 * `allow` absent means every tool on the integration. `allow` present makes the
 * integration an allowlist. `deny` always subtracts from whatever `allow` gave.
 */
export interface AgentSessionIntegrationPolicy {
    readonly allow: '*' | readonly string[];
    readonly deny: readonly string[];
}

export type AgentSessionToolsetPolicy = '*' | Readonly<Record<string, AgentSessionIntegrationPolicy>>;

export type AgentSessionPinnedTools = Readonly<Record<string, readonly string[]>>;

/** A tool the integration's MCP server listed, as opposed to a deployed action. */
export interface AgentSessionMcpToolDefinition {
    readonly inputSchema: Record<string, unknown>;
    readonly annotations?: Record<string, unknown>;
}

export interface AgentSessionCompiledTool {
    readonly name: string;
    readonly description: string;
    readonly instructions?: string;
    readonly tags?: ToolTags;
    readonly mcp?: AgentSessionMcpToolDefinition;
    /**
     * The name the session serves the tool under, stored only for a tool added after the session was
     * created. The rest are named in a fixed order on every request, which a late tool would shift.
     */
    readonly slug?: string;
}

/** `unavailable` means the MCP server could not be listed, so the session carries none of its tools. */
export type AgentSessionMcpServerStatus = 'available' | 'unavailable';

/**
 * An MCP server that was not connected when the session was created. It keeps the policy its tools go
 * through once the agent connects it and the server is listed.
 */
export interface AgentSessionPendingMcpServer extends AgentSessionIntegrationPolicy {
    readonly status: 'pending';
    /** A successful anonymous listing still needs to be refreshed after connection. */
    readonly publicToolsListed?: true;
    readonly pinnedNames: readonly string[];
}

export interface AgentSessionCompiledIntegration {
    readonly provider: string;
    readonly pinned: AgentSessionCompiledTool[];
    readonly searchable: AgentSessionCompiledTool[];
    readonly mcpServer?: AgentSessionMcpServerStatus | AgentSessionPendingMcpServer;
}

export type AgentSessionCompiledToolset = Record<string, AgentSessionCompiledIntegration>;

export interface AgentSessionToolNames {
    readonly provider: string;
    readonly pinned: string[];
    readonly searchable: string[];
}

export type AgentSessionToolsetCompilationErrorCode = 'unknown_integration' | 'unknown_tool' | 'unsupported_function_type' | 'tool_not_in_toolset';

export interface AgentSessionUnknownIntegrationsPayload {
    readonly integrations: string[];
}

export interface AgentSessionUnknownToolsPayload {
    readonly tools: {
        readonly integration_id: string;
        readonly tool: string;
    }[];
}

export interface AgentSessionUnsupportedFunctionTypesPayload {
    readonly tools: {
        readonly integration_id: string;
        readonly tool: string;
        readonly type: string;
    }[];
}

export interface AgentSessionToolsNotInToolsetPayload {
    readonly pinned: {
        readonly integration_id: string;
        readonly tool: string;
    }[];
}
