import axios, { AxiosError, CanceledError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Ok } from '@nangohq/utils';

import { toolsetSummary } from '../formatters/agentSession.js';
import * as agentSessionService from './agentSession.service.js';
import { hasPendingMcpServers, withMcpToolsDiscovered, withPublicMcpTools } from './agentSessionMcpDiscovery.service.js';
import { buildSessionTools } from './agentSessionToolCatalog.service/index.js';
import * as remoteMcpService from './remoteMcp.service.js';

import type { RemoteMcpTool } from './remoteMcp.service.js';
import type { AgentSession, AgentSessionCompiledToolset, AgentSessionResolvedConnections, DBEnvironment, DBTeam } from '@nangohq/types';

const trace = vi.hoisted(() => ({ setTag: vi.fn(), start: vi.fn() }));
vi.mock('dd-trace', () => ({
    default: {
        trace: (name: string, fn: (span: { setTag: typeof trace.setTag }) => unknown) => {
            trace.start(name);
            return fn({ setTag: trace.setTag });
        }
    }
}));

const inputSchema = { type: 'object', properties: {} };

const TOOLSET = {
    'notion-mcp': {
        provider: 'notion-mcp',
        pinned: [],
        searchable: [],
        mcpServer: { status: 'pending', allow: '*', deny: ['delete_page'], pinnedNames: ['search'] }
    },
    'linear-mcp': { provider: 'linear-mcp', pinned: [], searchable: [], mcpServer: { status: 'pending', allow: '*', deny: [], pinnedNames: [] } }
} satisfies AgentSessionCompiledToolset;

const NOTION_CREATED_IN_SESSION = { integrationId: 'notion-mcp', provider: 'notion-mcp', connectionId: 'notion-new', internalConnectionId: 10, configId: 20 };

function session(resolvedConnections: AgentSessionResolvedConnections, compiledToolset: AgentSessionCompiledToolset = TOOLSET): AgentSession {
    return {
        id: 'session-1',
        environmentId: 42,
        accountId: 1,
        resolvedConnections,
        compiledToolset,
        metaTools: { nangoToolSearch: true, nangoExecute: true, nangoProxy: false, nangoCreateConnection: { enabled: true, tags: {} } },
        expiresAt: new Date(),
        endedAt: null,
        endedReason: null,
        createdAt: new Date(),
        updatedAt: new Date()
    };
}

function discover(current: AgentSession) {
    return withMcpToolsDiscovered({ account: { id: 1 } as DBTeam, environment: { id: 42 } as DBEnvironment, plan: null, session: current });
}

function listsNotion(discovery: { status: 'available'; tools: RemoteMcpTool[] }) {
    return vi.spyOn(remoteMcpService, 'withRemoteMcpSession').mockResolvedValue({ logOperationId: undefined, result: Ok(discovery.tools) });
}

function storesWhatItIsGiven(base: AgentSessionCompiledToolset) {
    return vi
        .spyOn(agentSessionService, 'fillPendingMcpServers')
        .mockImplementation(async (_trx, { integrations }) => Promise.resolve(Ok({ ...base, ...integrations })));
}

describe('withMcpToolsDiscovered', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('lists an MCP server the agent connected, and stores its tools', async () => {
        const discoverMcpTools = listsNotion({
            status: 'available',
            tools: [
                { name: 'search', inputSchema },
                { name: 'delete_page', inputSchema }
            ]
        });
        const fillPendingMcpServers = storesWhatItIsGiven(TOOLSET);

        const current = await discover(session({ 'notion-mcp': NOTION_CREATED_IN_SESSION }));

        expect(discoverMcpTools).toHaveBeenCalledWith(
            expect.objectContaining({ integrationId: 'notion-mcp', connectionId: 'notion-new' }),
            expect.any(Function)
        );
        expect(current.compiledToolset['notion-mcp']).toEqual({
            provider: 'notion-mcp',
            pinned: [{ name: 'search', description: 'search', mcp: { inputSchema }, slug: 'notion-mcp__search' }],
            searchable: [],
            mcpServer: 'available'
        });
        expect(current.compiledToolset['linear-mcp']).toEqual(TOOLSET['linear-mcp']);
        expect(fillPendingMcpServers).toHaveBeenCalledWith(expect.anything(), {
            id: 'session-1',
            pending: ['notion-mcp', 'linear-mcp'],
            integrations: { 'notion-mcp': current.compiledToolset['notion-mcp'] }
        });
        expect(hasPendingMcpServers(current)).toBe(true);
    });

    it('keeps every name the session already gave out', async () => {
        const prefix = 'x'.repeat(64);
        const toolset: AgentSessionCompiledToolset = {
            'notion-mcp': {
                provider: 'notion-mcp',
                pinned: [],
                searchable: [{ name: `${prefix}_read`, description: 'read' }],
                mcpServer: { status: 'pending', allow: '*', deny: [], pinnedNames: [`${prefix}_delete`] }
            }
        };
        const before = session({ 'notion-mcp': NOTION_CREATED_IN_SESSION }, toolset);
        const namesBefore = [...buildSessionTools(before).callable].map(([name, tool]) => [name, tool.name] as const);
        listsNotion({ status: 'available', tools: [{ name: `${prefix}_delete`, inputSchema }] });
        storesWhatItIsGiven(toolset);

        const after = await discover(before);
        const callableAfter = buildSessionTools(after).callable;

        for (const [name, toolName] of namesBefore) {
            expect(callableAfter.get(name)?.name).toBe(toolName);
        }
        expect([...callableAfter.values()].map((tool) => tool.name)).toContain(`${prefix}_delete`);
    });

    it('serves what another request stored when it listed the server first', async () => {
        listsNotion({ status: 'available', tools: [{ name: 'search', inputSchema }] });
        const winner: AgentSessionCompiledToolset = {
            ...TOOLSET,
            'notion-mcp': { provider: 'notion-mcp', pinned: [], searchable: [], mcpServer: 'unavailable' }
        };
        vi.spyOn(agentSessionService, 'fillPendingMcpServers').mockResolvedValue(Ok(winner));

        const current = await discover(session({ 'notion-mcp': NOTION_CREATED_IN_SESSION }));

        expect(current.compiledToolset).toBe(winner);
    });

    it('does not list a server that is still not connected', async () => {
        const discoverMcpTools = vi.spyOn(remoteMcpService, 'withRemoteMcpSession');

        const current = session({});

        expect(await discover(current)).toBe(current);
        expect(discoverMcpTools).not.toHaveBeenCalled();
    });
});

describe('public MCP discovery at session creation', () => {
    const annotations = { readOnlyHint: true };
    const tools = ['search', 'preview', 'delete_page'].map((name) => ({ name, inputSchema, annotations }));
    const response = { status: 200, data: { jsonrpc: '2.0', id: 1, result: { tools } } };
    const pending = { status: 'pending', allow: '*', deny: [], pinnedNames: [] } as const;

    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('shares an anonymous request across integrations but applies each policy independently', async () => {
        vi.useFakeTimers();
        const post = vi.spyOn(axios, 'post').mockResolvedValue(response);
        const current = session(
            {},
            {
                calendar: {
                    provider: 'google-calendar-mcp',
                    pinned: [],
                    searchable: [],
                    mcpServer: { ...pending, pinnedNames: ['search'], deny: ['delete_page'] }
                },
                readonly: { provider: 'google-calendar-mcp', pinned: [], searchable: [], mcpServer: { ...pending, allow: ['preview', 'private_tool'] } }
            }
        );
        const compiled = await withPublicMcpTools(current);
        expect(post).toHaveBeenCalledWith(
            'https://calendarmcp.googleapis.com/mcp/v1',
            { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
            expect.objectContaining({ maxRedirects: 0, headers: { Accept: 'application/json, text/event-stream' } })
        );
        expect(toolsetSummary(compiled, {})).toEqual({
            calendar: { connected: false, tools_pinned: 1, tools_searchable: 1, mcp_server: 'available' },
            readonly: { connected: false, tools_pinned: 0, tools_searchable: 1, mcp_server: 'available' }
        });
        expect(compiled['calendar']?.pinned).toMatchObject([{ name: 'search', mcp: { inputSchema, annotations } }]);
        expect(compiled['calendar']?.searchable).toMatchObject([{ name: 'preview' }]);
        expect(compiled['readonly']?.searchable).toMatchObject([{ name: 'preview' }]);
        vi.advanceTimersByTime(60 * 60_000 - 1);
        await withPublicMcpTools(current);
        expect(post).toHaveBeenCalledTimes(1);
        expect(trace.start).toHaveBeenCalledExactlyOnceWith('server.agentSession.mcpPublicDiscovery');
        expect(trace.setTag).toHaveBeenCalledWith('nango.provider', 'google-calendar-mcp');
        expect(trace.setTag).toHaveBeenCalledWith('nango.outcome', 'available');
        expect(trace.setTag).toHaveBeenCalledWith('http.status_code', 200);
        expect(trace.setTag).toHaveBeenCalledWith('nango.tool_count', 3);
        vi.advanceTimersByTime(1);
        await withPublicMcpTools(current);
        expect(post).toHaveBeenCalledTimes(2);
    });

    it.each([
        { provider: 'linear-mcp', listed: tools },
        { provider: 'slack-mcp', listed: [] }
    ])('reports successful public discovery with no visible tools for $provider', async ({ provider, listed }) => {
        vi.spyOn(axios, 'post').mockResolvedValue({ status: 200, data: { jsonrpc: '2.0', id: 1, result: { tools: listed } } });
        const current = session(
            {},
            {
                integration: { provider, pinned: [], searchable: [], mcpServer: { ...pending, deny: tools.map((tool) => tool.name) } }
            }
        );

        const compiled = await withPublicMcpTools(current);

        expect(toolsetSummary(compiled, {})).toEqual({
            integration: { connected: false, tools_pinned: 0, tools_searchable: 0, mcp_server: 'available' }
        });
        expect(hasPendingMcpServers({ ...current, compiledToolset: compiled })).toBe(true);
    });

    it('replaces public tools with the authenticated list and keeps names for tools in both', async () => {
        const post = vi.spyOn(axios, 'post').mockResolvedValue(response);
        const compiled = await withPublicMcpTools(session({}, { 'notion-mcp': TOOLSET['notion-mcp'] }));
        expect(post).toHaveBeenCalledWith('https://mcp.notion.com/mcp', expect.anything(), expect.anything());
        expect(compiled['notion-mcp']?.searchable).toMatchObject([{ name: 'preview' }]);
        const authenticatedSchema = { type: 'object', properties: { query: { type: 'string' } } };
        listsNotion({
            status: 'available',
            tools: [
                { name: 'search', inputSchema: authenticatedSchema },
                { name: 'private_tool', inputSchema },
                { name: 'delete_page', inputSchema }
            ]
        });
        storesWhatItIsGiven(compiled);
        const after = await discover(session({ 'notion-mcp': NOTION_CREATED_IN_SESSION }, compiled));
        expect(after.compiledToolset['notion-mcp']?.pinned).toMatchObject([
            { name: 'search', slug: 'notion-mcp__search', mcp: { inputSchema: authenticatedSchema } }
        ]);
        expect(after.compiledToolset['notion-mcp']?.searchable).toMatchObject([{ name: 'private_tool' }]);
        expect(hasPendingMcpServers(after)).toBe(false);
    });

    it('caches unsupported responses for six hours and transient failures for five minutes', async () => {
        vi.useFakeTimers();
        const current = session({}, { mail: { provider: 'google-mail-mcp', pinned: [], searchable: [], mcpServer: pending } });
        const post = vi.spyOn(axios, 'post');
        const checkFailure = async (outcome: string, ttl: number) => {
            vi.clearAllMocks();
            expect(await withPublicMcpTools(current)).toBe(current.compiledToolset);
            vi.advanceTimersByTime(ttl - 1);
            expect(await withPublicMcpTools(current)).toBe(current.compiledToolset);
            expect(post).toHaveBeenCalledTimes(1);
            expect(trace.start).toHaveBeenCalledTimes(1);
            expect(trace.setTag).toHaveBeenCalledWith('nango.outcome', outcome);
            vi.advanceTimersByTime(1);
        };

        for (const status of [401, 403, 404, 405]) {
            post.mockResolvedValueOnce({ status });
            await checkFailure('unsupported', 6 * 60 * 60_000);
            expect(trace.setTag).toHaveBeenCalledWith('http.status_code', status);
        }
        const fiveMinutes = 5 * 60_000;
        for (const status of [429, 500, 503]) {
            post.mockResolvedValueOnce({ status });
            await checkFailure('http_error', fiveMinutes);
        }
        post.mockRejectedValueOnce(new CanceledError('timeout'));
        await checkFailure('timeout', fiveMinutes);
        post.mockRejectedValueOnce(new AxiosError('connection reset'));
        await checkFailure('network_error', fiveMinutes);
        post.mockResolvedValueOnce({ status: 200, data: { jsonrpc: '2.0', id: 1, error: { code: -32601 } } });
        await checkFailure('rpc_error', fiveMinutes);
        post.mockResolvedValueOnce({ status: 200, data: { jsonrpc: '2.0', id: 1, result: { tools, nextCursor: 'more' } } });
        await checkFailure('paginated', fiveMinutes);
        post.mockResolvedValueOnce({ status: 200, data: { jsonrpc: '2.0', id: 1, result: { tools: [{}] } } });
        await checkFailure('invalid_response', fiveMinutes);
        post.mockResolvedValueOnce(response);
        expect((await withPublicMcpTools(current))['mail']?.searchable).toHaveLength(3);
    });

    it('skips dynamic URLs and never probes an already connected server', async () => {
        const post = vi.spyOn(axios, 'post').mockRejectedValue(new Error('unexpected request'));
        const current = session(
            {},
            {
                generic: { provider: 'mcp-generic', pinned: [], searchable: [], mcpServer: pending },
                scoped: { provider: 'supabase-mcp', pinned: [], searchable: [], mcpServer: pending },
                connected: { provider: 'linear-mcp', pinned: [], searchable: [], mcpServer: 'unavailable' }
            }
        );
        expect(await withPublicMcpTools(current)).toBe(current.compiledToolset);
        expect(post).not.toHaveBeenCalled();
    });
});
