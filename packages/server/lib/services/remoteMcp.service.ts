import {
    Client,
    InsufficientScopeError,
    ProtocolError,
    SdkError,
    SdkErrorCode,
    SdkHttpError,
    StreamableHTTPClientTransport,
    UnauthorizedError
} from '@modelcontextprotocol/client';
import { ListToolsResultSchema } from '@modelcontextprotocol/core';
import axios from 'axios';
import tracer from 'dd-trace';
import { ZodError } from 'zod';

import { getProvider } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import { completeProxyResponse } from './mcpProxy.service.js';
import { MAX_MCP_PROXY_RESPONSE_BYTES, MAX_MCP_PROXY_RESPONSE_SIZE_LABEL, ProxyResponseFormatError, readProxyResponseBody } from './mcpProxyResponse.js';
import proxyService from './proxy.service.js';

import type { ProxyServiceError } from './proxy.service.js';
import type { CallToolResult, FetchLike, Tool } from '@modelcontextprotocol/client';
import type { DBEnvironment, DBPlan, DBTeam, HTTP_METHOD, OperationActor } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { Span } from 'dd-trace';

const CLIENT_INFO = { name: 'nango-agent-session', version: '1.0.0' };

// The transport insists on a URL, but every request goes through the proxy, which ignores it.
const PROXY_PLACEHOLDER_URL = new URL('https://nango-proxy.invalid/');

const INITIALIZE_TIMEOUT_MS = 10_000;
const TERMINATE_SESSION_TIMEOUT_MS = 2_000;
export const TOOL_CALL_TIMEOUT_MS = 60_000;

export interface RemoteMcpTool {
    name: string;
    description?: string | undefined;
    inputSchema: Record<string, unknown>;
    annotations?: Record<string, unknown> | undefined;
}

export type RemoteMcpErrorCode = 'proxy_failed' | 'http_error' | 'invalid_response' | 'response_too_large' | 'rpc_error' | 'timeout';

export class RemoteMcpError extends Error {
    public readonly code: RemoteMcpErrorCode;
    public readonly status: number | undefined;
    public readonly method: string | undefined;

    constructor({
        code,
        message,
        status,
        method,
        cause
    }: {
        code: RemoteMcpErrorCode;
        message: string;
        status?: number | undefined;
        method?: string | undefined;
        cause?: unknown;
    }) {
        super(message, { cause });
        this.name = 'RemoteMcpError';
        this.code = code;
        this.status = status;
        this.method = method;
    }

    get proxyError(): ProxyServiceError | undefined {
        return this.code === 'proxy_failed' ? (this.cause as ProxyServiceError) : undefined;
    }

    get insufficientScope(): InsufficientScopeError | undefined {
        return this.cause instanceof InsufficientScopeError ? this.cause : undefined;
    }
}

export interface RemoteMcpTarget {
    account: DBTeam;
    environment: DBEnvironment;
    plan: DBPlan | null;
    integrationId: string;
    connectionId: string;
    provider: string;
    actor?: OperationActor | undefined;
    logMeta?: Record<string, unknown> | undefined;
}

export interface RemoteMcpRun<T> {
    logOperationId: string | undefined;
    result: Result<T, RemoteMcpError>;
}

export function mcpEndpointOf(provider: string): string | undefined {
    return getProvider(provider)?.mcp_endpoint;
}

const HOUR_MS = 60 * 60_000;
const PUBLIC_LIST_TTL_MS = HOUR_MS;
const UNSUPPORTED_PROBE_TTL_MS = 6 * HOUR_MS;
const TRANSIENT_PROBE_TTL_MS = 5 * 60_000;
const UNSUPPORTED_STATUSES = new Set([401, 403, 404, 405]);

type PublicProbe =
    | { outcome: 'available'; tools: RemoteMcpTool[] }
    | { outcome: 'unsupported' | 'http_error' | 'timeout' | 'network_error' | 'invalid_response' | 'paginated' | 'rpc_error'; tools?: never };

// Only anonymous requests to fixed provider URLs can share a response.
// Cache the in-flight request too, so concurrent session creations share one public listing.
const publicLists = new Map<string, { expiresAt: number; probe: Promise<PublicProbe> }>();

export async function listPublicRemoteTools(provider: string): Promise<RemoteMcpTool[] | undefined> {
    const config = getProvider(provider);
    if (!config?.proxy?.base_url || !config.mcp_endpoint) {
        return undefined;
    }

    // Never interpolate connection settings or use a tenant-supplied server URL.
    const url = config.proxy.base_url.replace(/\/$/, '') + config.mcp_endpoint;
    if (!url.startsWith('https://') || url.includes('$')) {
        return undefined;
    }

    const cached = publicLists.get(url);
    if (cached && cached.expiresAt > Date.now()) {
        return (await cached.probe).tools;
    }

    const entry = { expiresAt: Date.now() + TRANSIENT_PROBE_TTL_MS, probe: fetchPublicTools(provider, url) };
    publicLists.set(url, entry);
    const result = await entry.probe;
    if (result.outcome === 'available') {
        entry.expiresAt = Date.now() + PUBLIC_LIST_TTL_MS;
    } else if (result.outcome === 'unsupported') {
        entry.expiresAt = Date.now() + UNSUPPORTED_PROBE_TTL_MS;
    }
    return result.tools;
}

async function fetchPublicTools(provider: string, url: string): Promise<PublicProbe> {
    return await tracer.trace<Promise<PublicProbe>>('server.agentSession.mcpPublicDiscovery', async (span: Span) => {
        span.setTag('nango.provider', provider);
        const result = await probePublicTools(url, span);
        span.setTag('nango.outcome', result.outcome);
        if (result.tools) {
            span.setTag('nango.tool_count', result.tools.length);
        }
        return result;
    });
}

async function probePublicTools(url: string, span: Span): Promise<PublicProbe> {
    const signal = AbortSignal.timeout(2000);
    try {
        const { data, status } = await axios.post<{ jsonrpc: string; id: number; result: unknown; error?: unknown }>(
            url,
            { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
            {
                headers: { Accept: 'application/json, text/event-stream' },
                maxRedirects: 0,
                maxContentLength: MAX_MCP_PROXY_RESPONSE_BYTES,
                validateStatus: () => true,
                signal
            }
        );
        span.setTag('http.status_code', status);
        if (status < 200 || status >= 300) {
            return { outcome: UNSUPPORTED_STATUSES.has(status) ? 'unsupported' : 'http_error' };
        }
        if (data?.jsonrpc !== '2.0' || data.id !== 1) {
            return { outcome: 'invalid_response' };
        }
        if (data.error) {
            return { outcome: 'rpc_error' };
        }
        const listed = ListToolsResultSchema.parse(data.result);
        // Only expose complete, single-response catalogs.
        return listed.nextCursor ? { outcome: 'paginated' } : { outcome: 'available', tools: listed.tools.map(toRemoteTool) };
    } catch (err) {
        if (signal.aborted || axios.isCancel(err)) {
            return { outcome: 'timeout' };
        }
        return { outcome: axios.isAxiosError(err) ? 'network_error' : 'invalid_response' };
    }
}

/**
 * Opens an MCP session on the integration's server, runs `fn` in it, and closes it. The MCP SDK
 * speaks the protocol, and its requests are sent through the Nango proxy, so the connection's
 * credentials are applied and refreshed the way any proxy call has them.
 */
export async function withRemoteMcpSession<T>(target: RemoteMcpTarget, fn: (client: Client) => Promise<Result<T, RemoteMcpError>>): Promise<RemoteMcpRun<T>> {
    const endpoint = mcpEndpointOf(target.provider);
    if (!endpoint) {
        return {
            logOperationId: undefined,
            result: Err(new RemoteMcpError({ code: 'invalid_response', message: `Provider '${target.provider}' has no MCP endpoint` }))
        };
    }

    const log: { operationId: string | undefined } = { operationId: undefined };
    const transport = new StreamableHTTPClientTransport(PROXY_PLACEHOLDER_URL, { fetch: proxyFetch({ target, endpoint, log }) });
    const client = new Client(CLIENT_INFO, { capabilities: {} });

    try {
        try {
            await client.connect(transport, { timeout: INITIALIZE_TIMEOUT_MS });
        } catch (err) {
            return { logOperationId: log.operationId, result: Err(toRemoteMcpError(err, 'initialize')) };
        }

        const result = await fn(client);
        return { logOperationId: log.operationId, result };
    } finally {
        await closeSession(client, transport);
    }
}

/**
 * Lists every tool the server has.
 */
export async function listRemoteTools(client: Client, { timeoutMs }: { timeoutMs?: number } = {}): Promise<Result<RemoteMcpTool[], RemoteMcpError>> {
    let listed: { tools: Tool[] };
    try {
        listed = await client.listTools(undefined, timeoutMs ? { timeout: timeoutMs } : undefined);
    } catch (err) {
        return Err(toRemoteMcpError(err, 'tools/list'));
    }

    return Ok(listed.tools.map(toRemoteTool));
}

/**
 * Runs one tool and hands back its result as the server gave it, once the SDK has checked it is a
 * valid MCP tool result. A result with `isError` set is still a result: the tool ran and said why it
 * failed.
 */
export async function callRemoteTool(
    client: Client,
    { name, args }: { name: string; args: Record<string, unknown> }
): Promise<Result<CallToolResult, RemoteMcpError>> {
    let result: CallToolResult;
    try {
        result = (await client.callTool({ name, arguments: args }, { timeout: TOOL_CALL_TIMEOUT_MS })) as CallToolResult;
    } catch (err) {
        return Err(toRemoteMcpError(err, 'tools/call'));
    }

    const { content, isError, structuredContent, _meta } = result;

    return Ok({
        content,
        ...(isError ? { isError } : {}),
        ...(structuredContent ? { structuredContent } : {}),
        ...(_meta ? { _meta } : {})
    });
}

export function toRemoteMcpError(err: unknown, method: string): RemoteMcpError {
    if (err instanceof RemoteMcpError) {
        return err;
    }

    if (err instanceof InsufficientScopeError) {
        return new RemoteMcpError({ code: 'http_error', message: err.message, status: 403, method, cause: err });
    }

    if (err instanceof UnauthorizedError) {
        return new RemoteMcpError({ code: 'http_error', message: 'The MCP server refused the credentials', status: 401, method, cause: err });
    }

    if (isTimeout(err)) {
        return new RemoteMcpError({ code: 'timeout', message: `The MCP server did not answer ${method} in time`, method, cause: err });
    }

    if (err instanceof SdkHttpError) {
        return new RemoteMcpError({ code: 'http_error', message: `The MCP server answered with HTTP ${err.status}`, status: err.status, method, cause: err });
    }

    if (err instanceof ProtocolError) {
        return new RemoteMcpError({ code: 'rpc_error', message: `The MCP server rejected ${method}: ${err.message}`, method, cause: err });
    }

    if (err instanceof SdkError) {
        return new RemoteMcpError({ code: 'invalid_response', message: err.message, method, cause: err });
    }

    if (err instanceof ZodError || err instanceof SyntaxError) {
        return new RemoteMcpError({ code: 'invalid_response', message: 'The body is not a JSON-RPC message', method, cause: err });
    }

    throw err;
}

function isTimeout(err: unknown): boolean {
    return err instanceof SdkError && err.code === SdkErrorCode.RequestTimeout;
}

function toRemoteTool(tool: Tool): RemoteMcpTool {
    return {
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        ...(tool.annotations ? { annotations: tool.annotations } : {})
    };
}

/**
 * Hands the SDK's requests to the Nango proxy and gives back what the server answered. The proxy
 * cannot hold a server-initiated event stream open, so the GET that would start one is answered
 * with 405 here, which tells the SDK the server offers none.
 */
function proxyFetch({ target, endpoint, log }: { target: RemoteMcpTarget; endpoint: string; log: { operationId: string | undefined } }): FetchLike {
    return async (_url, init) => {
        const method = (init?.method ?? 'GET').toUpperCase() as HTTP_METHOD;
        if (method === 'GET') {
            return new Response(null, { status: 405 });
        }

        const execution = await proxyService.request({
            account: target.account,
            environment: target.environment,
            plan: target.plan,
            method,
            endpoint,
            integrationId: target.integrationId,
            connectionId: target.connectionId,
            headers: toRecord(new Headers(init?.headers)),
            body: typeof init?.body === 'string' ? init.body : undefined,
            retries: 0,
            abortSignal: init?.signal ?? undefined,
            actor: target.actor,
            logMeta: target.logMeta,
            activityLogId: log.operationId
        });
        log.operationId ??= execution.logCtx?.id;

        if (execution.result.isErr()) {
            throw new RemoteMcpError({ code: 'proxy_failed', message: execution.result.error.message, cause: execution.result.error });
        }

        const response = execution.result.value;

        let body: Buffer;
        try {
            body = await readProxyResponseBody(response);
        } catch (err) {
            completeProxyResponse(response, err instanceof Error ? err : new Error('Failed to read the MCP server response'));
            throw unreadableResponseError(err, response.status);
        }
        completeProxyResponse(response);

        return new Response(body.length > 0 ? new Uint8Array(body) : null, { status: response.status, headers: toHeaders(response.headers) });
    };
}

function toRecord(headers: Headers): Record<string, string> {
    const result: Record<string, string> = {};
    headers.forEach((value, name) => {
        result[name] = value;
    });
    return result;
}

function toHeaders(headers: Record<string, unknown>): Headers {
    const result = new Headers();
    for (const [name, value] of Object.entries(headers)) {
        if (typeof value === 'string') {
            result.set(name, value);
        } else if (Array.isArray(value)) {
            result.set(name, value.join(', '));
        }
    }
    return result;
}

function unreadableResponseError(err: unknown, status: number): RemoteMcpError {
    if (err instanceof ProxyResponseFormatError && err.code === 'response_too_large') {
        return new RemoteMcpError({
            code: 'response_too_large',
            message: `The MCP server response exceeds the ${MAX_MCP_PROXY_RESPONSE_SIZE_LABEL} limit`,
            status,
            cause: err
        });
    }

    if (err instanceof ProxyResponseFormatError) {
        return new RemoteMcpError({ code: 'invalid_response', message: 'The body is binary or not UTF-8', status, cause: err });
    }

    return new RemoteMcpError({ code: 'invalid_response', message: 'The MCP server response could not be read', status, cause: err });
}

/** Closing the client aborts a DELETE still in flight, along with the proxy request behind it. */
async function closeSession(client: Client, transport: StreamableHTTPClientTransport): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
        transport.terminateSession().catch(() => undefined),
        new Promise<void>((resolve) => {
            timer = setTimeout(resolve, TERMINATE_SESSION_TIMEOUT_MS);
        })
    ]);
    clearTimeout(timer);
    await client.close().catch(() => undefined);
}
