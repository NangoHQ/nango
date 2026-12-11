import tracer from 'dd-trace';
import * as z from 'zod/v4';

import { invokeFunction, NangoError, toolService } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import { executeAction } from '../../../../services/action.service.js';
import * as agentGettingStartedService from '../../../../services/agentGettingStarted.service.js';
import { markAgentSessionToolCallCalledThrough, trackAgentSessionToolCall } from '../../../../services/agentSessionAnalytics.service.js';
import { resolveSessionConnection } from '../../../../services/agentSessionConnections.service.js';
import { toolResultForAgent } from '../../../../services/agentSessionResults.service.js';
import { executeToolDefinition } from '../../../../services/agentSessionToolCatalog.service/index.js';
import { callRemoteTool, withRemoteMcpSession } from '../../../../services/remoteMcp.service.js';
import { getOrchestrator } from '../../../../utils/utils.js';
import { PublicMcpError } from '../../../mcp/utils.js';
import { createConnectionTool } from '../createConnection/createConnection.js';
import { notConnectedGuidance } from '../notConnectedGuidance.js';
import { proxyTool } from '../proxy/proxy.js';
import { queryResultTool } from '../queryResult/queryResult.js';
import { invalidArgumentsOf, makeAgentSessionMcpTool, RemoteToolResult } from '../sessionTool.js';
import { toolSearchTool } from '../toolSearch/search.js';
import { actionExecutionErrorToMcp, functionInvokeErrorToMcp, remoteMcpErrorToMcp, toolUnavailableError } from './errors.js';

import type { AgentSessionMcpContext } from '../sessionTool.js';
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { AgentSession, AgentSessionMetaTool, AgentSessionResolvedConnection, FunctionSource } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { Span } from 'dd-trace';

// Same default as the public trigger endpoint.
const RETRY_MAX = 0;

const ROUTED_META_TOOLS = [toolSearchTool, proxyTool, createConnectionTool, queryResultTool];

export const executeTool = makeAgentSessionMcpTool({
    ...executeToolDefinition,
    onInvalidArguments: ({ session }, { error }) => {
        trackAgentSessionToolCall({ metaTool: 'nango_execute', session, errorCode: 'invalid_input', invalidArguments: invalidArgumentsOf(error) });
    },
    async handler({ args, ...context }) {
        const { session, callable } = context;

        const tool = callable.get(args.tool);

        // Agents mistake meta tools for integration tools and run them through here. What they meant is
        // unambiguous, and an error would cost them a turn they often do not take.
        const metaTool = tool ? undefined : ROUTED_META_TOOLS.find((candidate) => candidate.name === args.tool && candidate.isEnabled(session.metaTools));
        if (metaTool) {
            markAgentSessionToolCallCalledThrough('nango_execute');
            const input = isPlainObject(args.input) ? { ...args.input, ...purposeFor(metaTool.inputSchema, args) } : args.input;
            return await metaTool.handler(input, context);
        }

        if (!tool && args.tool === executeToolDefinition.name) {
            trackAgentSessionToolCall({
                metaTool: 'nango_execute',
                session,
                toolName: args.tool,
                goal: args.goal,
                intent: args.intent,
                errorCode: 'meta_tool_not_executable'
            });
            return Err(
                new PublicMcpError('nango_execute cannot run itself. Call nango_execute with the name of the tool you want to run.', {
                    code: 'meta_tool_not_executable'
                })
            );
        }

        if (!tool) {
            trackAgentSessionToolCall({
                metaTool: 'nango_execute',
                session,
                toolName: args.tool,
                goal: args.goal,
                intent: args.intent,
                errorCode: 'tool_not_in_session'
            });
            return Err(new PublicMcpError(unknownToolMessage(args.tool, session), { code: 'tool_not_in_session' }));
        }

        return await executeSessionTool({
            metaTool: 'nango_execute',
            integrationId: tool.integrationId,
            toolName: tool.name,
            pinned: tool.pinned,
            input: args.input,
            purpose: { goal: args.goal, intent: args.intent },
            context
        });
    }
});

/**
 * A slug carries no integration the agent can fall back to, so the message has to point somewhere
 * it can actually recover, and only at a tool the session still has.
 */
function unknownToolMessage(name: string, session: AgentSession): string {
    const recovery = session.metaTools.nangoToolSearch
        ? 'Use nango_tool_search to find one, or call a tool by the name it is listed under.'
        : 'Call a tool by the name it is listed under.';

    return `Tool '${name}' is not one of this session's tools. ${recovery}`;
}

/** Synchronous, so a tool is capped at the orchestrator's synchronous limit (NAN-6090, ~120s). */
export async function executeSessionTool({
    metaTool,
    integrationId,
    toolName,
    pinned,
    input,
    purpose,
    context
}: {
    metaTool?: AgentSessionMetaTool | undefined;
    integrationId: string;
    toolName: string;
    pinned: boolean;
    input?: unknown;
    purpose?: ToolCallPurpose | undefined;
    context: AgentSessionMcpContext;
}): Promise<Result<unknown>> {
    const { account, environment, session } = context;

    const track = (properties: ToolCallOutcome) => {
        trackAgentSessionToolCall({ metaTool, session, integrationId, toolName, pinned, ...purpose, ...properties });
        void agentGettingStartedService.recordToolCall({ accountId: account.id, session, succeeded: !properties.errorCode });
    };

    const integration = Object.hasOwn(session.compiledToolset, integrationId) ? session.compiledToolset[integrationId] : undefined;
    if (!integration) {
        track({ errorCode: 'unknown_integration' });
        return Err(
            new PublicMcpError(`Integration '${integrationId}' is not one of this session's integrations. Use one this session has.`, {
                code: 'unknown_integration',
                integrationId
            })
        );
    }

    const compiledTool = [...integration.pinned, ...integration.searchable].find((tool) => tool.name === toolName);
    if (!compiledTool) {
        track({ errorCode: 'tool_not_in_session' });
        return Err(
            new PublicMcpError(
                `Tool '${toolName}' is not in this session's toolset for integration '${integrationId}'. Use one of the session's own tools instead.`,
                {
                    code: 'tool_not_in_session',
                    integrationId
                }
            )
        );
    }

    const connection = await resolveSessionConnection({ session, integrationId });
    if (!connection) {
        track({ errorCode: 'integration_not_connected' });
        return Err(
            new PublicMcpError(
                `Integration '${integrationId}' has no connection in this session, so none of its tools can run. ${notConnectedGuidance(integrationId, session)}`,
                { code: 'integration_not_connected', integrationId }
            )
        );
    }

    if (compiledTool.mcp) {
        return await executeRemoteTool({
            integrationId,
            toolName,
            input,
            purpose,
            connection,
            context,
            track: (properties) => track({ ...properties, mcpTool: true })
        });
    }

    const resultForAgent = async (data: unknown, logOperationId: string | undefined) =>
        (await toolResultForAgent({ environmentId: environment.id, plan: context.plan, session, connection, toolName, data, logOperationId })) ?? data;

    return await tracer.trace<Promise<Result<unknown>>>('server.mcp.agentSession.execute', async (span: Span) => {
        // The same keys executeAction sets, so one concept is not queried under two names. It tags
        // only after its lookups, and those can fail, so a failed execution is attributable either way.
        span.setTag('nango.agentSessionId', session.id)
            .setTag('nango.accountId', account.id)
            .setTag('nango.environmentId', environment.id)
            .setTag('nango.providerConfigKey', integrationId)
            .setTag('nango.actionName', toolName);

        const resolved = await toolService.resolveTool({
            accountUuid: account.uuid,
            environmentId: environment.id,
            integration: { id: connection.configId, unique_key: integrationId, provider: connection.provider },
            name: toolName
        });
        if (resolved.isErr()) {
            span.setTag('nango.error', resolved.error);
            track({ errorCode: 'internal_error' });
            return Err(resolved.error);
        }

        const tool = resolved.value;
        if (tool.kind === 'missing') {
            track({ errorCode: 'tool_not_in_session', functionSource: tool.source });
            return Err(toolUnavailableError({ integrationId, toolName }));
        }

        if (tool.kind === 'function') {
            const { source: functionSource, version: functionVersion } = tool;

            const { logCtx, result } = await invokeFunction({
                operation: { type: 'tool', action: 'call' },
                account,
                environment,
                connectionId: connection.connectionId,
                integrationId,
                functionUuid: tool.uuid,
                input: tool.inputSchemaRef || !isEmptyObject(input) ? input : undefined,
                request: { method: 'POST', path: '/mcp', headers: {}, query: {} },
                invocationType: 'wait',
                orchestrator: getOrchestrator(),
                actor: { kind: 'session', id: session.id },
                logMeta: purpose
            });

            if (result.isErr()) {
                span.setTag('nango.error', result.error);
                track({
                    logOperationId: logCtx?.id,
                    functionSource,
                    functionVersion,
                    errorCode: result.error.code,
                    underlyingErrorCode: result.error.cause instanceof NangoError ? result.error.cause.type : undefined
                });
                return Err(functionInvokeErrorToMcp({ error: result.error, integrationId, toolName }));
            }

            track({ logOperationId: logCtx?.id, functionSource, functionVersion });
            return Ok(await resultForAgent('data' in result.value ? result.value.data : null, logCtx?.id));
        }

        const { logCtx, functionSource, functionVersion, result } = await executeAction({
            account,
            environment,
            connectionId: connection.connectionId,
            providerConfigKey: integrationId,
            actionName: toolName,
            input,
            rejectStringInput: true,
            isAsync: false,
            retryMax: RETRY_MAX,
            span,
            actor: { kind: 'session', id: session.id },
            logMeta: purpose
        });

        if (result.isErr()) {
            span.setTag('nango.error', result.error);
            track({
                logOperationId: logCtx?.id,
                functionSource,
                functionVersion,
                errorCode: result.error.code,
                underlyingErrorCode: result.error.nangoError?.type
            });
            return Err(actionExecutionErrorToMcp({ error: result.error, integrationId, toolName }));
        }

        track({ logOperationId: logCtx?.id, functionSource, functionVersion });
        return Ok(await resultForAgent('data' in result.value ? result.value.data : null, logCtx?.id));
    });
}

type ToolCallPurpose = {
    goal: string;
    intent: string;
};

interface ToolCallOutcome {
    logOperationId?: string | undefined;
    errorCode?: string | undefined;
    underlyingErrorCode?: string | undefined;
    mcpTool?: boolean | undefined;
    functionSource?: FunctionSource | undefined;
    functionVersion?: string | undefined;
    invalidArguments?: string[] | undefined;
}

async function executeRemoteTool({
    integrationId,
    toolName,
    input,
    purpose,
    connection,
    context,
    track
}: {
    integrationId: string;
    toolName: string;
    input: unknown;
    purpose: ToolCallPurpose | undefined;
    connection: AgentSessionResolvedConnection;
    context: AgentSessionMcpContext;
    track: (properties: ToolCallOutcome) => void;
}): Promise<Result<unknown>> {
    const { account, environment, plan, session } = context;

    if (input !== undefined && (typeof input !== 'object' || input === null || Array.isArray(input))) {
        track({ errorCode: 'invalid_input', invalidArguments: ['input: invalid_type'] });
        return Err(
            new PublicMcpError(`Tool '${toolName}' takes an object as its input. Correct the input and call it again.`, {
                code: 'invalid_input',
                integrationId
            })
        );
    }

    return await tracer.trace<Promise<Result<unknown>>>('server.mcp.agentSession.execute', async (span: Span) => {
        span.setTag('nango.agentSessionId', session.id)
            .setTag('nango.accountId', account.id)
            .setTag('nango.environmentId', environment.id)
            .setTag('nango.providerConfigKey', integrationId)
            .setTag('nango.connectionId', connection.connectionId)
            .setTag('nango.mcpToolName', toolName);

        const { logOperationId, result } = await withRemoteMcpSession(
            {
                account,
                environment,
                plan,
                integrationId,
                connectionId: connection.connectionId,
                provider: connection.provider,
                actor: { kind: 'session', id: session.id },
                logMeta: purpose
            },
            async (mcp) => await callRemoteTool(mcp, { name: toolName, args: (input as Record<string, unknown> | undefined) ?? {} })
        );

        if (result.isErr()) {
            span.setTag('nango.error', result.error);
            const error = remoteMcpErrorToMcp({ error: result.error, integrationId, toolName });
            track({ logOperationId, errorCode: error instanceof PublicMcpError ? error.code : 'internal_error', underlyingErrorCode: result.error.code });
            return Err(error);
        }

        track({ logOperationId, ...(result.value.isError ? { errorCode: 'tool_failed' } : {}) });

        // A failed call is returned in full, since the agent has to read it to recover.
        const data = result.value.isError ? undefined : remoteResultData(result.value);
        const forAgent =
            data === undefined ? null : await toolResultForAgent({ environmentId: environment.id, plan, session, connection, toolName, data, logOperationId });
        return Ok(forAgent ?? new RemoteToolResult(result.value));
    });
}

/**
 * What code over a stored MCP tool result reads: the structured content when the server sent it,
 * otherwise the text, parsed when it is JSON. Undefined when the result holds an image or anything
 * else code could not read, even next to structured content, so it is never stored or dropped.
 */
export function remoteResultData(result: CallToolResult): unknown {
    const texts: string[] = [];
    for (const block of result.content) {
        if (block.type !== 'text') {
            return undefined;
        }
        texts.push(block.text);
    }

    if (result.structuredContent) {
        return result.structuredContent;
    }

    const values = texts.map(parseJsonOrText);
    return values.length === 1 ? values[0] : values;
}

function parseJsonOrText(text: string): unknown {
    try {
        return JSON.parse(text) as unknown;
    } catch {
        return text;
    }
}

/** Only the purpose fields the meta tool takes, since its schema rejects any other key. */
function purposeFor(schema: z.ZodType, { goal, intent }: ToolCallPurpose): Partial<ToolCallPurpose> {
    const keys = schema instanceof z.ZodObject ? Object.keys(schema.shape) : [];
    return { ...(keys.includes('goal') ? { goal } : {}), ...(keys.includes('intent') ? { intent } : {}) };
}

function isPlainObject(input: unknown): input is Record<string, unknown> {
    return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function isEmptyObject(input: unknown): boolean {
    return isPlainObject(input) && Object.keys(input).length === 0;
}
