import { Readable } from 'node:stream';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { records } from '@nangohq/records';
import { Err, Ok } from '@nangohq/utils';

import { buildSessionTools } from '../../../../services/agentSessionToolCatalog.service/index.js';
import { ProxyServiceError } from '../../../../services/proxy.service.js';
import { PublicMcpError } from '../../../mcp/utils.js';
import { RemoteToolResult } from '../sessionTool.js';

import type { ProxyServiceRequest, ProxyServiceResponse } from '../../../../services/proxy.service.js';
import type { AgentSessionMcpContext } from '../sessionTool.js';
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { UpsertSummary } from '@nangohq/records';
import type { AgentSession, AgentSessionCompiledToolset, DBEnvironment, DBTeam } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { MockInstance } from 'vitest';

// Storing a result rereads the session to check it has not ended, and unit tests have no database.
vi.mock('../../../../services/agentSession.service.js', async () => {
    const { Ok } = await import('@nangohq/utils');
    return { getAgentSession: () => Promise.resolve(Ok({ endedAt: null })) };
});

vi.mock('../../../../services/agentGettingStarted.service.js', () => ({ recordToolCall: () => Promise.resolve() }));

const request = vi.fn();
vi.mock('../../../../services/proxy.service.js', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    default: { request: (...args: unknown[]) => request(...args) }
}));

const { executeSessionTool, remoteResultData } = await import('./execute.js');

const TOOLSET: AgentSessionCompiledToolset = {
    'linear-mcp': {
        provider: 'linear-mcp',
        pinned: [],
        searchable: [{ name: 'list_issues', description: 'List issues', mcp: { inputSchema: { type: 'object' } } }],
        mcpServer: 'available'
    }
};

function context(metaTools: Partial<AgentSession['metaTools']> = {}): AgentSessionMcpContext {
    const session: AgentSession = {
        id: 'session-1',
        environmentId: 1,
        accountId: 1,
        resolvedConnections: {
            'linear-mcp': { integrationId: 'linear-mcp', provider: 'linear-mcp', connectionId: 'linear-acme', internalConnectionId: 10, configId: 20 }
        },
        compiledToolset: TOOLSET,
        metaTools: { nangoToolSearch: true, nangoExecute: true, nangoProxy: false, nangoCreateConnection: { enabled: false, tags: {} }, ...metaTools },
        expiresAt: new Date(),
        endedAt: null,
        endedReason: null,
        createdAt: new Date(),
        updatedAt: new Date()
    };

    return { account: { id: 1 } as DBTeam, environment: { id: 1 } as DBEnvironment, plan: null, session, callable: buildSessionTools(session).callable };
}

function response({ status = 200, body = '', headers = {} }: { status?: number; body?: string; headers?: Record<string, string> }) {
    const value: ProxyServiceResponse = {
        outcome: status >= 400 ? 'upstream_error' : 'success',
        status,
        headers: { 'content-type': 'application/json', ...headers },
        body: Readable.from([Buffer.from(body)]),
        complete: () => Promise.resolve()
    };
    return { logCtx: { id: 'log-1' }, result: Ok(value) };
}

/** Answers the handshake, then hands `onCall` every later JSON-RPC request. */
function mcpServer(
    onCall: (
        message: { id?: number; method: string; params?: unknown },
        params: ProxyServiceRequest
    ) => ReturnType<typeof response> | Promise<ReturnType<typeof response>>
) {
    request.mockImplementation((params: ProxyServiceRequest) => {
        const message = bodyOf(params) as { id?: number; method: string; params?: unknown } | undefined;
        if (params.method === 'DELETE' || message?.id === undefined) {
            return Promise.resolve(response({ status: 202 }));
        }
        if (message.method === 'initialize') {
            return Promise.resolve(
                response({
                    body: JSON.stringify({
                        jsonrpc: '2.0',
                        id: message.id,
                        result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'linear', version: '1' } }
                    }),
                    headers: { 'mcp-session-id': 'remote-session' }
                })
            );
        }
        return Promise.resolve(onCall(message, params));
    });
}

function bodyOf(params: ProxyServiceRequest): unknown {
    return typeof params.body === 'string' ? JSON.parse(params.body) : undefined;
}

async function execute(input?: unknown, purpose?: { goal: string; intent: string }): Promise<Result<unknown>> {
    return await executeSessionTool({
        metaTool: 'nango_execute',
        integrationId: 'linear-mcp',
        toolName: 'list_issues',
        pinned: false,
        input,
        purpose,
        context: context()
    });
}

function codeOf(result: Result<unknown>): string | undefined {
    if (result.isOk()) {
        expect.fail('Expected an error');
    }
    return result.error instanceof PublicMcpError ? result.error.code : undefined;
}

describe('executeSessionTool on an MCP server tool', () => {
    beforeEach(() => {
        request.mockReset();
    });

    it('calls the tool through the proxy and passes its result through', async () => {
        const result = { content: [{ type: 'text' as const, text: 'ENG-1' }], structuredContent: { issues: ['ENG-1'] } };
        mcpServer((message) => response({ body: JSON.stringify({ jsonrpc: '2.0', id: message.id, result }) }));

        const executed = await execute({ team: 'ENG' });

        expect(executed.unwrap()).toEqual(new RemoteToolResult(result));
        const call = request.mock.calls
            .map(([params]) => params as ProxyServiceRequest)
            .find((params) => (bodyOf(params) as { method?: string } | undefined)?.method === 'tools/call');
        expect(call).toMatchObject({
            endpoint: '/mcp',
            integrationId: 'linear-mcp',
            connectionId: 'linear-acme',
            headers: { 'mcp-session-id': 'remote-session' },
            actor: { kind: 'session', id: 'session-1' },
            activityLogId: 'log-1'
        });
        expect(call && bodyOf(call)).toMatchObject({ method: 'tools/call', params: { name: 'list_issues', arguments: { team: 'ENG' } } });
        expect(request.mock.calls.at(-1)?.[0]).toMatchObject({ method: 'DELETE' });
    });

    it('logs the goal and the intent on the operation the first proxy call creates', async () => {
        const purpose = { goal: 'triage the open bugs in Linear', intent: 'list the open issues' };
        mcpServer((message) => response({ body: JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { content: [] } }) }));

        await execute({ team: 'ENG' }, purpose);

        expect(request.mock.calls[0]?.[0]).toMatchObject({ logMeta: purpose, activityLogId: undefined });
    });

    it('reads a result sent as an event stream', async () => {
        const result = { content: [{ type: 'text' as const, text: 'none' }], isError: true };
        mcpServer((message) =>
            response({
                body: `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: message.id, result })}\n\n`,
                headers: { 'content-type': 'text/event-stream' }
            })
        );

        expect((await execute()).unwrap()).toEqual(new RemoteToolResult(result));
    });

    it('rejects a result that is not valid MCP', async () => {
        mcpServer((message) => response({ body: JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { content: 'nope' } }) }));

        expect(codeOf(await execute())).toBe('provider_error');
    });

    it('keeps the _meta the server put on its result', async () => {
        const result = { content: [{ type: 'text' as const, text: 'ENG-1' }], _meta: { 'linear/request': 'abc' } };
        mcpServer((message) => response({ body: JSON.stringify({ jsonrpc: '2.0', id: message.id, result }) }));

        expect((await execute()).unwrap()).toEqual(new RemoteToolResult(result));
    });

    it('reports a rejected handshake as the server failing, not the tool, and still closes the session', async () => {
        request.mockImplementation((params: ProxyServiceRequest) => {
            const message = bodyOf(params) as { id?: number; method: string } | undefined;
            if (params.method === 'DELETE' || message?.id === undefined) {
                return Promise.resolve(response({ status: 202 }));
            }
            return Promise.resolve(
                response({
                    body: JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32600, message: 'Bad handshake' } }),
                    headers: { 'mcp-session-id': 'remote-session' }
                })
            );
        });

        expect(codeOf(await execute())).toBe('provider_error');
        expect(request.mock.calls.at(-1)?.[0]).toMatchObject({ method: 'DELETE', headers: { 'mcp-session-id': 'remote-session' } });
    });

    it('rejects a protocol version the client does not know', async () => {
        request.mockImplementation((params: ProxyServiceRequest) => {
            const message = bodyOf(params) as { id?: number } | undefined;
            return Promise.resolve(
                message?.id !== undefined
                    ? response({ body: JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2099-01-01' } }) })
                    : response({ status: 202 })
            );
        });

        expect(codeOf(await execute())).toBe('provider_error');
        expect(
            request.mock.calls.some(
                ([params]) => (params as ProxyServiceRequest).body && ((params as ProxyServiceRequest).body as { method?: string }).method === 'tools/call'
            )
        ).toBe(false);
    });

    it('reports a JSON-RPC error as a failed tool', async () => {
        mcpServer((message) => response({ body: JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32602, message: 'Unknown team' } }) }));

        expect(codeOf(await execute())).toBe('tool_failed');
    });

    it('reports a result over the size limit as a failed tool', async () => {
        mcpServer(() => response({ body: 'x'.repeat(5_000_001) }));

        expect(codeOf(await execute())).toBe('tool_failed');
    });

    it('reports a body that is not JSON-RPC as the server failing', async () => {
        mcpServer(() => response({ body: '{"not":"jsonrpc"}' }));

        expect(codeOf(await execute())).toBe('provider_error');
    });

    it('reports a tool that never answers as possibly having run, and cancels the proxy call', async () => {
        vi.useFakeTimers();
        try {
            let hungRequest: ProxyServiceRequest | undefined;
            mcpServer((_message, params) => {
                hungRequest = params;
                return new Promise((_resolve, reject) => params.abortSignal?.addEventListener('abort', () => reject(new Error('aborted'))));
            });

            const running = execute();
            await vi.advanceTimersByTimeAsync(60_000);
            const result = await running;

            expect(codeOf(result)).toBe('tool_failed');
            expect(result.isErr() && result.error.message).toContain('may still have run');
            expect(hungRequest?.abortSignal?.aborted).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it('names the missing permission when the server refuses one tool for insufficient scope', async () => {
        mcpServer(() => response({ status: 403, headers: { 'www-authenticate': 'Bearer error="insufficient_scope", scope="issues:write"' } }));

        const result = await execute();

        expect(codeOf(result)).toBe('tool_failed');
        expect(result.isErr() && result.error.message).toContain("missing the permission 'issues:write'");
    });

    it('reports a plain 403 on one tool as that tool failing, not as a disconnected integration', async () => {
        mcpServer(() => response({ status: 403 }));

        const result = await execute();

        expect(codeOf(result)).toBe('tool_failed');
        expect(result.isErr() && result.error.message).toContain('HTTP 403');
    });

    it('asks for a reconnect when the server refuses the handshake with a 403', async () => {
        request.mockResolvedValue(response({ status: 403 }));

        expect(codeOf(await execute())).toBe('integration_not_connected');
    });

    it('asks for a reconnect when the server refuses the credentials', async () => {
        mcpServer(() => response({ status: 401 }));

        expect(codeOf(await execute())).toBe('integration_not_connected');
    });

    it('maps a proxy failure the way nango_proxy does', async () => {
        request.mockResolvedValue({
            logCtx: undefined,
            result: Err(new ProxyServiceError({ code: 'connection_not_found', message: 'Connection not found', status: 404 }))
        });

        expect(codeOf(await execute())).toBe('connection_deleted');
    });

    it('rejects an input that is not an object before calling the server', async () => {
        expect(codeOf(await execute(['ENG']))).toBe('invalid_input');
        expect(request).not.toHaveBeenCalled();
    });
});

describe('executeSessionTool on an MCP server tool with nango_query_result', () => {
    let upsert: MockInstance<typeof records.upsert>;
    const ISSUES = { issues: Array.from({ length: 50 }, (_, i) => ({ id: `ENG-${i}`, description: 'x'.repeat(500) })) };

    beforeEach(() => {
        request.mockReset();
        upsert = vi.spyOn(records, 'upsert').mockResolvedValue(Ok({} as UpsertSummary));
    });

    afterEach(() => {
        upsert.mockRestore();
    });

    async function executeWith(result: CallToolResult, metaTools: Partial<AgentSession['metaTools']> = { nangoQueryResult: true }) {
        mcpServer((message) => response({ body: JSON.stringify({ jsonrpc: '2.0', id: message.id, result }) }));
        return await executeSessionTool({ integrationId: 'linear-mcp', toolName: 'list_issues', pinned: false, input: {}, context: context(metaTools) });
    }

    it('stores it and returns a reference in place of the remote result', async () => {
        const executed = await executeWith({ content: [{ type: 'text', text: JSON.stringify(ISSUES) }], structuredContent: ISSUES });

        expect(executed.unwrap()).toMatchObject({
            result_id: expect.any(String),
            truncated: true,
            shape: expect.stringContaining('issues: {'),
            sample: { issues: [expect.objectContaining({ id: 'ENG-0' }), expect.objectContaining({ id: 'ENG-1' }), '… 48 more items'] }
        });
        expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ connectionId: 10, model: '_nango_agent_session_session-1' }));
    });

    it('returns a small result in full with its result_id', async () => {
        const executed = await executeWith({ content: [{ type: 'text', text: '{"issues":[]}' }] });

        expect(executed.unwrap()).toEqual({ result_id: expect.any(String), truncated: false, data: { issues: [] } });
        await vi.waitFor(() => expect(upsert).toHaveBeenCalled());
    });

    it('passes it through when nango_query_result is off', async () => {
        const result: CallToolResult = { content: [{ type: 'text', text: JSON.stringify(ISSUES) }] };

        const executed = await executeWith(result, {});

        expect(executed.unwrap()).toEqual(new RemoteToolResult(result));
        expect(upsert).not.toHaveBeenCalled();
    });

    it('passes a failed call through in full', async () => {
        const result: CallToolResult = { content: [{ type: 'text', text: 'x'.repeat(20_000) }], isError: true };

        const executed = await executeWith(result);

        expect(executed.unwrap()).toEqual(new RemoteToolResult(result));
        expect(upsert).not.toHaveBeenCalled();
    });

    it('passes through an image sent next to structured content, rather than storing the structured content alone', async () => {
        const result: CallToolResult = {
            content: [{ type: 'image', data: 'aGVsbG8=', mimeType: 'image/png' }],
            structuredContent: ISSUES
        };

        const executed = await executeWith(result);

        expect(executed.unwrap()).toEqual(new RemoteToolResult(result));
        expect(upsert).not.toHaveBeenCalled();
    });

    it('passes through a result that holds more than text', async () => {
        const result: CallToolResult = {
            content: [
                { type: 'text', text: 'x'.repeat(20_000) },
                { type: 'image', data: 'aGVsbG8=', mimeType: 'image/png' }
            ]
        };

        const executed = await executeWith(result);

        expect(executed.unwrap()).toEqual(new RemoteToolResult(result));
        expect(upsert).not.toHaveBeenCalled();
    });
});

describe('remoteResultData', () => {
    it('prefers the structured content', () => {
        expect(remoteResultData({ content: [{ type: 'text', text: 'ignored' }], structuredContent: { a: 1 } })).toEqual({ a: 1 });
    });

    it('parses a JSON text block', () => {
        expect(remoteResultData({ content: [{ type: 'text', text: '[1,2]' }] })).toEqual([1, 2]);
    });

    it('keeps text that is not JSON as a string', () => {
        expect(remoteResultData({ content: [{ type: 'text', text: 'plain' }] })).toBe('plain');
    });

    it('returns several text blocks as a list', () => {
        expect(
            remoteResultData({
                content: [
                    { type: 'text', text: '{"a":1}' },
                    { type: 'text', text: 'note' }
                ]
            })
        ).toEqual([{ a: 1 }, 'note']);
    });

    it('returns nothing for content code could not read', () => {
        expect(remoteResultData({ content: [{ type: 'image', data: 'aGVsbG8=', mimeType: 'image/png' }] })).toBeUndefined();
    });
});
