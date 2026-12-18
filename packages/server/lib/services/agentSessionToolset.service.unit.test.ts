import axios from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { functionLookupService } from '@nangohq/shared';

import { toolsetSummary } from '../formatters/agentSession.js';
import { compileToolset, compileToolsetFromFunctions, withDiscoveredMcpTools } from './agentSessionToolset.service.js';

import type { McpServerDiscovery } from './agentSessionMcpDiscovery.service.js';
import type { AgentSessionToolsetCompilationError } from './agentSessionToolset.service.js';
import type { ToolsetInventoryRow } from '@nangohq/shared';
import type {
    AgentSessionCompiledIntegration,
    AgentSessionCompiledTool,
    AgentSessionCompiledToolset,
    AgentSessionPinnedTools,
    AgentSessionToolsetPolicy,
    ToolTags
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';

function action(integrationId: string, name: string, overrides: Partial<ToolsetInventoryRow> = {}): ToolsetInventoryRow {
    return {
        integration_id: integrationId,
        provider: integrationId,
        name,
        type: 'action',
        description: `${name} description`,
        enabled: true,
        ...overrides
    };
}

function emptyIntegration(integrationId: string): ToolsetInventoryRow {
    return { integration_id: integrationId, provider: integrationId, name: null, type: null, description: null, enabled: null };
}

const functions: ToolsetInventoryRow[] = [
    action('notion', 'read_doc'),
    action('notion', 'upsert_doc'),
    action('notion', 'delete_doc'),
    action('notion', 'sync_pages', { type: 'sync' }),
    action('notion', 'archive_doc', { enabled: false }),
    action('slack', 'send_message'),
    action('slack', 'list_channels'),
    emptyIntegration('gmail')
];

function compile({
    toolset,
    pinnedTools,
    connectedIntegrations = ['notion', 'slack']
}: {
    toolset?: AgentSessionToolsetPolicy | undefined;
    pinnedTools?: AgentSessionPinnedTools | undefined;
    connectedIntegrations?: string[];
}) {
    return compileToolsetFromFunctions({ toolset, pinnedTools, connectedIntegrations, functions });
}

function integration(compiled: AgentSessionCompiledToolset, integrationId: string): AgentSessionCompiledIntegration {
    const entry = compiled[integrationId];
    if (!entry) {
        throw new Error(`Expected ${integrationId} in the compiled toolset`);
    }

    return entry;
}

function names(tools: AgentSessionCompiledTool[]): string[] {
    return tools.map((tool) => tool.name);
}

function expectError(result: Result<AgentSessionCompiledToolset, AgentSessionToolsetCompilationError>): AgentSessionToolsetCompilationError {
    if (!result.isErr()) {
        throw new Error('Expected the compilation to fail');
    }

    return result.error;
}

describe('compileToolset', () => {
    it('keeps tool instructions and tags', () => {
        const name = 'read_doc';
        const searchableName = 'search_docs';
        const instructions = 'Read before updating.';
        const tags: ToolTags = {
            read_only_hint: 'true',
            category: 'documents',
            labels: ['read', 'notes'],
            required_scopes: { all: ['documents:read'] }
        };
        const compiled = compileToolsetFromFunctions({
            toolset: undefined,
            pinnedTools: { notion: [name] },
            connectedIntegrations: ['notion'],
            functions: [action('notion', name, { type: 'tool', instructions, tags }), action('notion', searchableName, { type: 'tool', instructions, tags })]
        });

        expect(integration(compiled.unwrap(), 'notion').pinned).toEqual([{ name, description: `${name} description`, instructions, tags }]);
        expect(integration(compiled.unwrap(), 'notion').searchable).toEqual([
            { name: searchableName, description: `${searchableName} description`, instructions, tags }
        ]);
    });

    it('defaults to every connected integration, all searchable', () => {
        const compiled = compile({ toolset: undefined });

        expect(compiled.isOk()).toBe(true);
        expect(compiled.unwrap()).toEqual({
            notion: {
                provider: 'notion',
                pinned: [],
                searchable: [
                    { name: 'read_doc', description: 'read_doc description' },
                    { name: 'upsert_doc', description: 'upsert_doc description' },
                    { name: 'delete_doc', description: 'delete_doc description' }
                ]
            },
            slack: {
                provider: 'slack',
                pinned: [],
                searchable: [
                    { name: 'send_message', description: 'send_message description' },
                    { name: 'list_channels', description: 'list_channels description' }
                ]
            }
        });
    });

    it('excludes syncs and disabled actions from the default', () => {
        const compiled = compile({ toolset: undefined, connectedIntegrations: ['notion'] });

        expect(names(integration(compiled.unwrap(), 'notion').searchable)).toEqual(['read_doc', 'upsert_doc', 'delete_doc']);
    });

    it('takes the whole environment on the explicit star, connected or not', () => {
        const compiled = compile({ toolset: '*' });

        expect(Object.keys(compiled.unwrap())).toEqual(['notion', 'slack', 'gmail']);
        expect(integration(compiled.unwrap(), 'gmail')).toEqual({ provider: 'gmail', pinned: [], searchable: [] });
    });

    it('treats an explicit allow as an allowlist', () => {
        const compiled = compile({ toolset: { notion: { allow: ['read_doc'], deny: [] } } });

        expect(Object.keys(compiled.unwrap())).toEqual(['notion']);
        expect(names(integration(compiled.unwrap(), 'notion').searchable)).toEqual(['read_doc']);
    });

    it('subtracts a deny list from everything else', () => {
        const compiled = compile({ toolset: { notion: { allow: '*', deny: ['delete_doc'] } } });

        expect(names(integration(compiled.unwrap(), 'notion').searchable)).toEqual(['read_doc', 'upsert_doc']);
    });

    it('lets deny win over an explicit allow', () => {
        const compiled = compile({ toolset: { notion: { allow: ['read_doc', 'delete_doc'], deny: ['delete_doc'] } } });

        expect(names(integration(compiled.unwrap(), 'notion').searchable)).toEqual(['read_doc']);
    });

    it('splits pinned tools out of the searchable set', () => {
        const compiled = compile({ toolset: { notion: { allow: '*', deny: [] } }, pinnedTools: { notion: ['upsert_doc'] } });

        expect(names(integration(compiled.unwrap(), 'notion').pinned)).toEqual(['upsert_doc']);
        expect(names(integration(compiled.unwrap(), 'notion').searchable)).toEqual(['read_doc', 'delete_doc']);
    });

    it('pins against the default toolset', () => {
        const compiled = compile({ toolset: undefined, pinnedTools: { slack: ['send_message'] } });

        expect(names(integration(compiled.unwrap(), 'slack').pinned)).toEqual(['send_message']);
    });

    it('rejects an integration that does not exist in the environment', () => {
        const compiled = expectError(compile({ toolset: { notion: { allow: '*', deny: [] }, hubspot: { allow: '*', deny: [] } } }));

        expect(compiled.code).toBe('unknown_integration');
        expect(compiled.payload).toEqual({ integrations: ['hubspot'] });
    });

    it('rejects pinning on an integration that does not exist', () => {
        const compiled = expectError(compile({ toolset: { notion: { allow: '*', deny: [] } }, pinnedTools: { hubspot: ['anything'] } }));

        expect(compiled.code).toBe('unknown_integration');
        expect(compiled.payload).toEqual({ integrations: ['hubspot'] });
    });

    it('rejects an allowed tool that does not exist', () => {
        const compiled = expectError(compile({ toolset: { notion: { allow: ['read_doc', 'read_dco'], deny: [] } } }));

        expect(compiled.code).toBe('unknown_tool');
        expect(compiled.payload).toEqual({ tools: [{ integration_id: 'notion', tool: 'read_dco' }] });
    });

    it('rejects a denied tool that does not exist, so a typo cannot silently expose it', () => {
        const compiled = expectError(compile({ toolset: { notion: { allow: '*', deny: ['delete_dco'] } } }));

        expect(compiled.code).toBe('unknown_tool');
        expect(compiled.payload).toEqual({ tools: [{ integration_id: 'notion', tool: 'delete_dco' }] });
    });

    it('rejects a disabled action as unknown', () => {
        const compiled = expectError(compile({ toolset: { notion: { allow: ['archive_doc'], deny: [] } } }));

        expect(compiled.code).toBe('unknown_tool');
        expect(compiled.payload).toEqual({ tools: [{ integration_id: 'notion', tool: 'archive_doc' }] });
    });

    it('rejects a function that is not an action', () => {
        const compiled = expectError(compile({ toolset: { notion: { allow: ['sync_pages'], deny: [] } } }));

        expect(compiled.code).toBe('unsupported_function_type');
        expect(compiled.payload).toEqual({ tools: [{ integration_id: 'notion', tool: 'sync_pages', type: 'sync' }] });
    });

    it('reports the wrong function type ahead of unknown names', () => {
        const compiled = expectError(compile({ toolset: { notion: { allow: ['sync_pages', 'read_dco'], deny: [] } } }));

        expect(compiled.code).toBe('unsupported_function_type');
    });

    it('exposes enabled tools alongside actions', () => {
        const compiled = compileToolsetFromFunctions({
            toolset: { notion: { allow: ['read_doc', 'summarize_doc'], deny: [] } },
            pinnedTools: { notion: ['summarize_doc'] },
            connectedIntegrations: ['notion'],
            functions: [...functions, action('notion', 'summarize_doc', { type: 'tool' })]
        }).unwrap();

        expect(names(integration(compiled, 'notion').pinned)).toEqual(['summarize_doc']);
        expect(names(integration(compiled, 'notion').searchable)).toEqual(['read_doc']);
    });

    it('rejects a disabled tool as unknown', () => {
        const compiled = expectError(
            compileToolsetFromFunctions({
                toolset: { notion: { allow: ['summarize_doc'], deny: [] } },
                pinnedTools: undefined,
                connectedIntegrations: ['notion'],
                functions: [...functions, action('notion', 'summarize_doc', { type: 'tool', enabled: false })]
            })
        );

        expect(compiled.code).toBe('unknown_tool');
    });

    it('rejects a pinned tool the toolset denies', () => {
        const compiled = expectError(compile({ toolset: { notion: { allow: ['read_doc'], deny: [] } }, pinnedTools: { notion: ['delete_doc'] } }));

        expect(compiled.code).toBe('tool_not_in_toolset');
        expect(compiled.payload).toEqual({ pinned: [{ integration_id: 'notion', tool: 'delete_doc' }] });
    });

    it('rejects a pinned tool on an integration outside the toolset', () => {
        const compiled = expectError(compile({ toolset: { notion: { allow: '*', deny: [] } }, pinnedTools: { slack: ['send_message'] } }));

        expect(compiled.code).toBe('tool_not_in_toolset');
        expect(compiled.payload).toEqual({ pinned: [{ integration_id: 'slack', tool: 'send_message' }] });
    });

    it('does not let a prototype integration id fall out of the result', () => {
        const proto = '__proto__';
        const compiled = compileToolsetFromFunctions({
            toolset: undefined,
            pinnedTools: undefined,
            connectedIntegrations: [proto],
            functions: [action(proto, 'read_doc')]
        });

        expect(Object.keys(compiled.unwrap())).toEqual([proto]);
    });
});

describe('compileToolsetFromFunctions with MCP servers', () => {
    const inputSchema = { type: 'object', properties: { query: { type: 'string' } } } as const;

    function mcpTool(name: string) {
        return { name, description: `${name} description`, inputSchema };
    }

    const linearFunctions: ToolsetInventoryRow[] = [emptyIntegration('linear-mcp'), action('linear-mcp', 'deployed_action')];

    function compileMcp({
        toolset,
        pinnedTools,
        discovery = {
            status: 'available',
            tools: [{ ...mcpTool('list_issues'), annotations: { readOnlyHint: true } }, mcpTool('create_issue'), mcpTool('deployed_action')]
        }
    }: {
        toolset?: AgentSessionToolsetPolicy | undefined;
        pinnedTools?: AgentSessionPinnedTools | undefined;
        discovery?: McpServerDiscovery;
    }) {
        return compileToolsetFromFunctions({
            toolset,
            pinnedTools,
            connectedIntegrations: ['linear-mcp'],
            functions: linearFunctions,
            mcpServers: new Map([['linear-mcp', discovery]])
        });
    }

    it('adds the tools the server listed, with their schemas, next to deployed actions', () => {
        const linear = integration(compileMcp({}).unwrap(), 'linear-mcp');

        expect(linear.mcpServer).toBe('available');
        expect(names(linear.searchable)).toEqual(['deployed_action', 'list_issues', 'create_issue']);
        expect(linear.searchable.find((tool) => tool.name === 'list_issues')?.mcp).toEqual({ inputSchema, annotations: { readOnlyHint: true } });
        expect(linear.searchable.find((tool) => tool.name === 'create_issue')?.mcp).toEqual({ inputSchema });
        expect(linear.searchable.find((tool) => tool.name === 'deployed_action')?.mcp).toBeUndefined();
    });

    it('keeps a server tool that shares its name with a sync, since a sync cannot be called', () => {
        const linear = integration(
            compileToolsetFromFunctions({
                toolset: { 'linear-mcp': { allow: ['list_issues'], deny: [] } },
                pinnedTools: undefined,
                connectedIntegrations: ['linear-mcp'],
                functions: [...linearFunctions, action('linear-mcp', 'list_issues', { type: 'sync' })],
                mcpServers: new Map([['linear-mcp', { status: 'available', tools: [mcpTool('list_issues')] }]])
            }).unwrap(),
            'linear-mcp'
        );

        expect(linear.searchable.map((tool) => ({ name: tool.name, mcp: tool.mcp }))).toEqual([{ name: 'list_issues', mcp: { inputSchema } }]);
    });

    it('filters and pins server tools by exact name', () => {
        const linear = integration(
            compileMcp({
                toolset: { 'linear-mcp': { allow: ['list_issues', 'create_issue'], deny: ['create_issue'] } },
                pinnedTools: { 'linear-mcp': ['list_issues'] }
            }).unwrap(),
            'linear-mcp'
        );

        expect(names(linear.pinned)).toEqual(['list_issues']);
        expect(linear.searchable).toEqual([]);
    });

    it('rejects a name the server did not list', () => {
        const compiled = expectError(compileMcp({ toolset: { 'linear-mcp': { allow: '*', deny: ['delete_issues'] } } }));

        expect(compiled.code).toBe('unknown_tool');
        expect(compiled.payload).toEqual({ tools: [{ integration_id: 'linear-mcp', tool: 'delete_issues' }] });
    });

    it('still rejects a pinned name the toolset denies when the server could not be listed', () => {
        const compiled = expectError(
            compileMcp({
                toolset: { 'linear-mcp': { allow: '*', deny: ['list_issues'] } },
                pinnedTools: { 'linear-mcp': ['list_issues'] },
                discovery: { status: 'unavailable' }
            })
        );

        expect(compiled.code).toBe('tool_not_in_toolset');
    });

    it('still compiles when the server could not be listed, and marks it unavailable', () => {
        const linear = integration(
            compileMcp({
                toolset: { 'linear-mcp': { allow: ['list_issues', 'deployed_action'], deny: [] } },
                pinnedTools: { 'linear-mcp': ['list_issues'] },
                discovery: { status: 'unavailable' }
            }).unwrap(),
            'linear-mcp'
        );

        expect(linear.mcpServer).toBe('unavailable');
        expect(linear.pinned).toEqual([]);
        expect(names(linear.searchable)).toEqual(['deployed_action']);
    });
});

describe('MCP servers connected mid-session', () => {
    const inputSchema = { type: 'object', properties: { query: { type: 'string' } } } as const;

    function mcpTool(name: string) {
        return { name, description: `${name} description`, inputSchema };
    }

    const notionMcpFunctions: ToolsetInventoryRow[] = [emptyIntegration('notion-mcp'), action('notion-mcp', 'deployed_action')];

    function compilePending({ toolset, pinnedTools }: { toolset: AgentSessionToolsetPolicy; pinnedTools?: AgentSessionPinnedTools | undefined }) {
        return compileToolsetFromFunctions({
            toolset,
            pinnedTools,
            connectedIntegrations: [],
            functions: notionMcpFunctions,
            hasMcpServer: () => true
        });
    }

    it('keeps the policy of an MCP server that is not connected yet', () => {
        const notion = integration(
            compilePending({ toolset: { 'notion-mcp': { allow: '*', deny: ['delete_page'] } }, pinnedTools: { 'notion-mcp': ['search'] } }).unwrap(),
            'notion-mcp'
        );

        expect(notion.mcpServer).toEqual({ status: 'pending', allow: '*', deny: ['delete_page'], pinnedNames: ['search'] });
        expect(names(notion.searchable)).toEqual(['deployed_action']);
    });

    it('keeps no policy for an integration without an MCP server', () => {
        const notion = integration(
            compileToolsetFromFunctions({
                toolset: '*',
                pinnedTools: undefined,
                connectedIntegrations: [],
                functions: notionMcpFunctions,
                hasMcpServer: () => false
            }).unwrap(),
            'notion-mcp'
        );

        expect(notion.mcpServer).toBeUndefined();
    });

    it('still rejects a pinned name the toolset denies', () => {
        const compiled = expectError(
            compilePending({ toolset: { 'notion-mcp': { allow: '*', deny: ['search'] } }, pinnedTools: { 'notion-mcp': ['search'] } })
        );

        expect(compiled.code).toBe('tool_not_in_toolset');
    });

    it('adds the tools the server listed through the kept policy', () => {
        const pending = integration(
            compilePending({
                toolset: { 'notion-mcp': { allow: '*', deny: ['delete_page'] } },
                pinnedTools: { 'notion-mcp': ['search'] }
            }).unwrap(),
            'notion-mcp'
        );

        const notion = withDiscoveredMcpTools({
            integration: pending,
            discovery: { status: 'available', tools: [mcpTool('search'), mcpTool('fetch'), mcpTool('delete_page'), mcpTool('deployed_action')] }
        });

        expect(notion.mcpServer).toBe('available');
        expect(names(notion.pinned)).toEqual(['search']);
        expect(notion.pinned[0]?.mcp).toEqual({ inputSchema });
        expect(names(notion.searchable)).toEqual(['deployed_action', 'fetch']);
        expect(notion.searchable[0]?.mcp).toBeUndefined();
    });

    it('marks the server unavailable when it could not be listed', () => {
        const pending = integration(compilePending({ toolset: '*' }).unwrap(), 'notion-mcp');

        const notion = withDiscoveredMcpTools({ integration: pending, discovery: { status: 'unavailable' } });

        expect(notion.mcpServer).toBe('unavailable');
        expect(names(notion.searchable)).toEqual(['deployed_action']);
    });

    it('leaves an integration that was already listed alone', () => {
        const listed: AgentSessionCompiledIntegration = { provider: 'notion-mcp', pinned: [], searchable: [], mcpServer: 'available' };

        expect(withDiscoveredMcpTools({ integration: listed, discovery: { status: 'available', tools: [mcpTool('search')] } })).toBe(listed);
    });
});

describe('public MCP catalogs at session creation', () => {
    const inputSchema = { type: 'object', properties: {} };
    const annotations = { readOnlyHint: true };
    const tools = ['list_events', 'create_event', 'delete_event'].map((name) => ({ name, inputSchema, annotations }));
    const params = { environmentId: 1, connectedIntegrations: [], toolset: '*' as const, pinnedTools: undefined };

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('shares only the public listing, applying each disconnected integration policy separately', async () => {
        vi.useFakeTimers();
        vi.spyOn(functionLookupService, 'findToolsetInventory').mockResolvedValue([
            { ...emptyIntegration('calendar'), provider: 'google-calendar-mcp' },
            { ...emptyIntegration('readonly'), provider: 'google-calendar-mcp' },
            emptyIntegration('notion-mcp')
        ]);
        const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { jsonrpc: '2.0', id: 1, result: { tools } } });
        const compiled = (
            await compileToolset({
                ...params,
                toolset: {
                    calendar: { allow: '*', deny: ['delete_event'] },
                    readonly: { allow: ['list_events'], deny: [] },
                    'notion-mcp': { allow: '*', deny: [] }
                },
                pinnedTools: { calendar: ['list_events'] }
            })
        ).unwrap();

        expect(post).toHaveBeenCalledWith(
            'https://calendarmcp.googleapis.com/mcp/v1',
            { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
            expect.objectContaining({ maxRedirects: 0 })
        );
        expect(toolsetSummary(compiled, {})).toEqual({
            calendar: { connected: false, tools_pinned: 1, tools_searchable: 1, mcp_server: 'available' },
            readonly: { connected: false, tools_pinned: 0, tools_searchable: 1, mcp_server: 'available' },
            'notion-mcp': { connected: false, tools_pinned: 0, tools_searchable: 0 }
        });
        expect(compiled['calendar']?.pinned).toMatchObject([{ name: 'list_events', mcp: { inputSchema, annotations } }]);
        expect(compiled['calendar']?.searchable).toMatchObject([{ name: 'create_event' }]);
        expect(compiled['readonly']?.searchable).toMatchObject([{ name: 'list_events' }]);
        expect((await compileToolset(params)).unwrap()['calendar']?.searchable).toHaveLength(3);
        expect(post).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(5 * 60_000);
        await compileToolset(params);
        expect(post).toHaveBeenCalledTimes(2);
    });

    it('keeps failed or incomplete listings pending for authenticated discovery and retries on a new session', async () => {
        vi.spyOn(functionLookupService, 'findToolsetInventory').mockResolvedValue([emptyIntegration('google-mail-mcp')]);
        const post = vi
            .spyOn(axios, 'post')
            .mockRejectedValueOnce(new Error('timeout'))
            .mockResolvedValueOnce({ data: { jsonrpc: '2.0', id: 1, result: { tools, nextCursor: 'more' } } });
        for (let i = 0; i < 2; i++) {
            expect((await compileToolset(params)).unwrap()['google-mail-mcp']).toMatchObject({ searchable: [], mcpServer: { status: 'pending' } });
        }
        expect(post).toHaveBeenCalledTimes(2);
    });

    it('never falls back to public tools for a connected integration', async () => {
        vi.spyOn(functionLookupService, 'findToolsetInventory').mockResolvedValue([emptyIntegration('google-mail-mcp')]);
        const post = vi.spyOn(axios, 'post').mockRejectedValue(new Error('unexpected request'));
        const compiled = (
            await compileToolset({
                ...params,
                connectedIntegrations: ['google-mail-mcp'],
                mcpServers: new Map([['google-mail-mcp', { status: 'unavailable' }]])
            })
        ).unwrap();
        expect(compiled['google-mail-mcp']).toMatchObject({ searchable: [], mcpServer: 'unavailable' });
        expect(post).not.toHaveBeenCalled();
    });
});
