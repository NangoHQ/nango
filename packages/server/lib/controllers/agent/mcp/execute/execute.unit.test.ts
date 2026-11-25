import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { connectionService, NangoError, productTracking, toolService } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import { ActionExecutionError } from '../../../../services/action.service.js';
import { buildSessionTools, executeInputSchema } from '../../../../services/agentSessionToolCatalog.service/index.js';
import { McpActionInputError } from '../../../mcp/actions/execute.js';
import { InternalMcpError, PublicMcpError } from '../../../mcp/utils.js';

import type * as actionService from '../../../mcp/actions/execute.js';
import type { AgentSessionMcpContext } from '../sessionTool.js';
import type * as NangoShared from '@nangohq/shared';
import type { FunctionInvokeError, ResolvedTool } from '@nangohq/shared';
import type {
    AgentSession,
    AgentSessionCompiledToolset,
    AgentSessionCreateConnectionConfig,
    AgentSessionMetaTools,
    AgentSessionResolvedConnections,
    DBEnvironment,
    DBSyncConfig,
    DBTeam,
    FunctionInvocationErrorCode
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';

const executeAction = vi.fn();
vi.mock('../../../mcp/actions/execute.js', async (importOriginal) => ({
    ...(await importOriginal<typeof actionService>()),
    executeMcpAction: (...args: unknown[]) => executeAction(...args)
}));

const invokeFunction = vi.fn();
vi.mock('@nangohq/shared', async (importOriginal) => ({
    ...(await importOriginal<typeof NangoShared>()),
    invokeFunction: (...args: unknown[]) => invokeFunction(...args)
}));
vi.mock('../../../../utils/utils.js', () => ({ getOrchestrator: () => ({}) }));

const recordToolCall = vi.fn();
vi.mock('../../../../services/agentGettingStarted.service.js', () => ({
    recordToolCall: (...args: unknown[]) => recordToolCall(...args)
}));

const { executeSessionTool, executeTool } = await import('./execute.js');
const { executeDirectToolCall } = await import('../directCall.js');
const { callAgentSessionTool } = await import('../sessionTool.js');
const { createConnectionTool } = await import('../createConnection/createConnection.js');
const { proxyTool } = await import('../proxy/proxy.js');
const { toolSearchTool } = await import('../toolSearch/search.js');

const TOOL = {
    kind: 'function',
    uuid: '11111111-1111-4111-8111-111111111111',
    source: 'repo',
    version: '9f86d081884c7d65',
    inputSchemaRef: '#/definitions/ReadDocInput'
} satisfies ResolvedTool;

beforeEach(() => {
    vi.spyOn(toolService, 'resolveTool').mockResolvedValue(Ok({ kind: 'deployed', config: { enabled: true } as DBSyncConfig }));
    invokeFunction.mockReset().mockResolvedValue({ logCtx: undefined, result: Ok({ data: { ok: true } }) });
});

function functionInvokeError(code: FunctionInvocationErrorCode, { cause, errors = [] }: { cause?: unknown; errors?: unknown[] } = {}): FunctionInvokeError {
    return Object.assign(new Error(code, { cause }), { code, errors }) as unknown as FunctionInvokeError;
}

const TOOLSET: AgentSessionCompiledToolset = {
    notion: {
        provider: 'notion',
        pinned: [{ name: 'read_doc', description: 'read a doc' }],
        searchable: [{ name: 'upsert_doc', description: 'upsert a doc' }]
    }
};

const CONNECTIONS: AgentSessionResolvedConnections = {
    notion: { integrationId: 'notion', provider: 'notion', connectionId: 'notion-acme', internalConnectionId: 10, configId: 20 }
};

function context({
    compiledToolset = TOOLSET,
    resolvedConnections = CONNECTIONS,
    createConnection
}: {
    compiledToolset?: AgentSessionCompiledToolset;
    resolvedConnections?: AgentSessionResolvedConnections;
    createConnection?: AgentSessionCreateConnectionConfig;
} = {}): AgentSessionMcpContext {
    const session: AgentSession = {
        id: 'session-1',
        environmentId: 1,
        accountId: 1,
        resolvedConnections,
        compiledToolset,
        metaTools: { nangoToolSearch: true, nangoExecute: true, nangoProxy: false, nangoCreateConnection: createConnection ?? { enabled: false, tags: {} } },
        expiresAt: new Date(),
        endedAt: null,
        endedReason: null,
        createdAt: new Date(),
        updatedAt: new Date()
    };

    return {
        account: { id: 1, uuid: '11111111-1111-4111-8111-111111111111' } as DBTeam,
        environment: { id: 1 } as DBEnvironment,
        plan: null,
        session,
        callable: buildSessionTools(session).callable
    };
}

async function execute(toolName: string, args: Partial<Parameters<typeof executeSessionTool>[0]> = {}) {
    const pinned = TOOLSET['notion']?.pinned.some((tool) => tool.name === toolName) ?? false;

    return await executeSessionTool({ metaTool: 'nango_execute', integrationId: 'notion', toolName, pinned, context: context(), ...args });
}

function errorOf(result: Result<unknown>): Error {
    if (result.isOk()) {
        expect.fail(`Expected an error, got ${JSON.stringify(result.value)}`);
    }
    return result.error;
}

function codeOf(result: Result<unknown>): string | undefined {
    const error = errorOf(result);
    return error instanceof PublicMcpError ? error.code : undefined;
}

function integrationOf(result: Result<unknown>): string | undefined {
    const error = errorOf(result);
    return error instanceof PublicMcpError ? error.integrationId : undefined;
}

const PURPOSE = { goal: 'summarize the roadmap doc in Notion', intent: 'read the roadmap doc' };

describe('executeSessionTool', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    beforeEach(() => {
        executeAction.mockReset().mockResolvedValue({ logCtx: undefined, result: Ok({ data: { ok: true } }) });
        recordToolCall.mockReset();
    });

    it('records a successful tool call for getting started', async () => {
        await execute('read_doc', { input: { id: '1' } });

        expect(recordToolCall).toHaveBeenCalledWith(expect.objectContaining({ accountId: 1, succeeded: true }));
    });

    it('records a failed tool call as not succeeded', async () => {
        executeAction.mockResolvedValue({ logCtx: undefined, result: Err(new ActionExecutionError({ code: 'action_failed', message: 'boom' })) });

        await execute('read_doc', { input: { id: '1' } });

        expect(recordToolCall).toHaveBeenCalledWith(expect.objectContaining({ succeeded: false }));
    });

    it('runs a pinned tool on the connection the session resolved', async () => {
        const result = await execute('read_doc', { input: { id: '1' } });

        expect(result.unwrap()).toStrictEqual({ ok: true });
        expect(executeAction).toHaveBeenCalledWith(
            expect.objectContaining({
                connectionId: 'notion-acme',
                providerConfigKey: 'notion',
                actionName: 'read_doc',
                input: { id: '1' },
                isAsync: false
            })
        );
    });

    it('stamps the session as the actor of the run', async () => {
        await execute('read_doc');

        expect(executeAction).toHaveBeenCalledWith(expect.objectContaining({ actor: { kind: 'session', id: 'session-1' } }));
    });

    it('runs a searchable tool, which is callable without being listed', async () => {
        const result = await execute('upsert_doc');

        expect(result.isOk()).toBe(true);
        expect(executeAction).toHaveBeenCalledWith(expect.objectContaining({ actionName: 'upsert_doc' }));
    });

    // A tool's input is validated against its own deployed schema, and 34 template actions have a
    // non-object root: anrok's transaction actions take an array, others a oneOf or a bare null.
    it.each([[[{ id: '1' }]], ['a string'], [null], [42], [false], [0], ['']])('passes a non-object input through as %j', async (input) => {
        const parsed = executeInputSchema.safeParse({ tool: 'notion__read_doc', input, ...PURPOSE });

        expect(parsed.success).toBe(true);

        await execute('read_doc', { input });
        expect(executeAction).toHaveBeenCalledWith(expect.objectContaining({ input }));
    });

    it('sends no input when the caller omits it', async () => {
        await execute('read_doc');

        expect(executeAction).toHaveBeenCalledWith(expect.objectContaining({ input: undefined }));
    });

    it('refuses a tool that is not in the session toolset', async () => {
        const result = await execute('delete_doc');

        expect(result.isErr()).toBe(true);
        expect(errorOf(result)).toBeInstanceOf(PublicMcpError);
        expect(errorOf(result).message).toBe(
            "Tool 'delete_doc' is not in this session's toolset for integration 'notion'. Use one of the session's own tools instead."
        );
        expect(codeOf(result)).toBe('tool_not_in_session');
        expect(integrationOf(result)).toBe('notion');
        expect(executeAction).not.toHaveBeenCalled();
    });

    it('refuses an integration the session does not have', async () => {
        const result = await execute('read_doc', { integrationId: 'slack' });

        expect(errorOf(result).message).toBe("Integration 'slack' is not one of this session's integrations. Use one this session has.");
        expect(codeOf(result)).toBe('unknown_integration');
        expect(integrationOf(result)).toBe('slack');
        expect(executeAction).not.toHaveBeenCalled();
    });

    it.each(['constructor', 'toString', '__proto__'])('refuses %s as an integration id', async (integrationId) => {
        const result = await execute('read_doc', { integrationId });

        expect(errorOf(result)).toBeInstanceOf(PublicMcpError);
        expect(errorOf(result).message).toBe(`Integration '${integrationId}' is not one of this session's integrations. Use one this session has.`);
        expect(executeAction).not.toHaveBeenCalled();
    });

    it('never runs on a connection the caller chose', async () => {
        await execute('read_doc', { input: { connection_id: 'someone-elses' } });

        expect(executeAction).toHaveBeenCalledWith(expect.objectContaining({ connectionId: 'notion-acme' }));
    });

    it('refuses a tool on an integration the tenant has no connection for', async () => {
        const result = await execute('read_doc', { context: context({ resolvedConnections: {} }) });

        expect(errorOf(result)).toBeInstanceOf(PublicMcpError);
        expect(errorOf(result).message).toBe(
            "Integration 'notion' has no connection in this session, so none of its tools can run. Tell the user they need to connect it, and carry on with the tools you do have."
        );
        expect(codeOf(result)).toBe('integration_not_connected');
        expect(integrationOf(result)).toBe('notion');
        expect(executeAction).not.toHaveBeenCalled();
    });

    it('points a session that can connect at nango_create_connection', async () => {
        vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);

        const result = await execute('read_doc', { context: context({ resolvedConnections: {}, createConnection: { enabled: true, tags: {} } }) });

        expect(errorOf(result).message).toBe(
            "Integration 'notion' has no connection in this session, so none of its tools can run. Call nango_create_connection with integration 'notion' to get a link the user can follow, then try again once they tell you they are done."
        );
        expect(codeOf(result)).toBe('integration_not_connected');
        expect(executeAction).not.toHaveBeenCalled();
    });

    it('tells the agent a new session is needed when the connection was deleted', async () => {
        executeAction.mockResolvedValue({
            logCtx: undefined,
            result: Err(new ActionExecutionError({ code: 'unknown_connection', message: 'Failed to find connection' }))
        });

        const result = await execute('read_doc');

        expect(codeOf(result)).toBe('connection_deleted');
        expect(integrationOf(result)).toBe('notion');
        expect(errorOf(result).message).toContain('a new session is needed');
    });

    it('tells the agent which tool failed and why', async () => {
        executeAction.mockResolvedValue({
            logCtx: undefined,
            result: Err(new ActionExecutionError({ code: 'unknown_action', message: 'Action not found' }))
        });

        const result = await execute('read_doc');

        expect(errorOf(result)).toBeInstanceOf(PublicMcpError);
        expect(errorOf(result).message).toBe(
            "Tool 'read_doc' is not available on integration 'notion'. Use another tool for the task, or tell the user it cannot be done."
        );
        expect(codeOf(result)).toBe('tool_not_in_session');
        expect(integrationOf(result)).toBe('notion');
    });

    it("passes the action's own failure back to the agent", async () => {
        executeAction.mockResolvedValue({
            logCtx: undefined,
            result: Err(new ActionExecutionError({ code: 'action_failed', message: 'wrapped', nangoError: { message: 'the doc is locked' } as never }))
        });

        const result = await execute('read_doc');

        expect(errorOf(result).message).toBe(
            "Tool 'read_doc' ran on integration 'notion' and failed: the doc is locked. Read the failure before deciding whether to call it again with different input or to tell the user."
        );
        expect(codeOf(result)).toBe('tool_failed');
    });

    it('surfaces the reason an action failure carries, and nothing else its payload holds', async () => {
        executeAction.mockResolvedValue({
            logCtx: undefined,
            result: Err(
                new ActionExecutionError({
                    code: 'action_failed',
                    message: 'wrapped',
                    nangoError: {
                        message: 'Failed to perform the action',
                        payload: {
                            error: {
                                message: 'the document is locked',
                                stack: 'at handler (/srv/app.js:1:1)',
                                authorization: 'Bearer super-secret-token'
                            }
                        }
                    } as never
                })
            )
        });

        const result = await execute('read_doc');

        expect(errorOf(result).message).toBe(
            "Tool 'read_doc' ran on integration 'notion' and failed: Failed to perform the action: the document is locked. Read the failure before deciding whether to call it again with different input or to tell the user."
        );
    });

    it.each([
        {
            shape: 'every message in a GraphQL errors array',
            errors: [{ message: 'Invalid scope: read_content required', extensions: { code: 'FORBIDDEN' } }, { message: 'Page not found' }],
            reason: 'Invalid scope: read_content required; Page not found'
        },
        {
            shape: 'the entries that carry a message',
            errors: [{ extensions: { code: 'FORBIDDEN' } }, { message: 'Page not found' }],
            reason: 'Page not found'
        },
        { shape: 'an errors string', errors: 'Invalid API key', reason: 'Invalid API key' },
        { shape: 'an array of error strings', errors: ['Page not found', 'Title is required'], reason: 'Page not found; Title is required' }
    ])('surfaces $shape', async ({ errors, reason }) => {
        executeAction.mockResolvedValue({
            logCtx: undefined,
            result: Err(
                new ActionExecutionError({
                    code: 'action_failed',
                    message: 'wrapped',
                    nangoError: { message: 'An error occurred during an HTTP call', payload: { errors } } as never
                })
            )
        });

        const result = await execute('read_doc');

        expect(errorOf(result).message).toBe(
            `Tool 'read_doc' ran on integration 'notion' and failed: An error occurred during an HTTP call: ${reason}. Read the failure before deciding whether to call it again with different input or to tell the user.`
        );
    });

    it('falls back to the error message when the errors carry no message', async () => {
        executeAction.mockResolvedValue({
            logCtx: undefined,
            result: Err(
                new ActionExecutionError({
                    code: 'action_failed',
                    message: 'wrapped',
                    nangoError: { message: 'An error occurred during an HTTP call', payload: { errors: [{ extensions: { code: 'FORBIDDEN' } }] } } as never
                })
            )
        });

        const result = await execute('read_doc');

        expect(errorOf(result).message).toBe(
            "Tool 'read_doc' ran on integration 'notion' and failed: An error occurred during an HTTP call. Read the failure before deciding whether to call it again with different input or to tell the user."
        );
    });

    it('does not repeat a reason the error message already carries', async () => {
        executeAction.mockResolvedValue({
            logCtx: undefined,
            result: Err(
                new ActionExecutionError({
                    code: 'action_failed',
                    message: 'wrapped',
                    nangoError: {
                        message: 'The action script failed with an error: {"name":"Error","message":"the document is locked"}',
                        payload: { error: 'the document is locked' }
                    } as never
                })
            )
        });

        const result = await execute('read_doc');

        expect(errorOf(result).message).toBe(
            'Tool \'read_doc\' ran on integration \'notion\' and failed: The action script failed with an error: {"name":"Error","message":"the document is locked"}. Read the failure before deciding whether to call it again with different input or to tell the user.'
        );
    });

    it('hides an internal failure from the agent', async () => {
        executeAction.mockResolvedValue({
            logCtx: undefined,
            result: Err(new ActionExecutionError({ code: 'internal_error', message: 'Failed to run action' }))
        });

        const result = await execute('read_doc');

        expect(errorOf(result)).toBeInstanceOf(InternalMcpError);
        expect(errorOf(result).message).toBe('Internal error');
    });

    it('runs a tool by invoking it as the session', async () => {
        vi.spyOn(toolService, 'resolveTool').mockResolvedValue(Ok(TOOL));

        const result = await execute('read_doc', { input: { id: '1' } });

        expect(result.unwrap()).toStrictEqual({ ok: true });
        expect(toolService.resolveTool).toHaveBeenCalledWith({
            accountUuid: context().account.uuid,
            environmentId: 1,
            integration: { id: 20, unique_key: 'notion', provider: 'notion' },
            name: 'read_doc'
        });
        expect(invokeFunction).toHaveBeenCalledWith(
            expect.objectContaining({
                connectionId: 'notion-acme',
                integrationId: 'notion',
                functionUuid: TOOL.uuid,
                operation: { type: 'tool', action: 'call' },
                input: { id: '1' },
                invocationType: 'wait',
                actor: { kind: 'session', id: 'session-1' }
            })
        );
        expect(executeAction).not.toHaveBeenCalled();
    });

    it('logs the goal and the intent on the invocation', async () => {
        vi.spyOn(toolService, 'resolveTool').mockResolvedValue(Ok(TOOL));

        await execute('read_doc', { input: { id: '1' }, purpose: PURPOSE });

        expect(invokeFunction).toHaveBeenCalledWith(expect.objectContaining({ logMeta: PURPOSE }));
    });

    it('omits empty MCP arguments for a tool without an input schema', async () => {
        vi.spyOn(toolService, 'resolveTool').mockResolvedValue(Ok({ ...TOOL, inputSchemaRef: null }));

        await execute('read_doc', { input: {} });

        expect(invokeFunction).toHaveBeenCalledWith(expect.objectContaining({ input: undefined }));
        expect(executeAction).not.toHaveBeenCalled();
    });

    it.each([
        { source: 'catalog', expected: 'catalog' },
        { source: 'repo', expected: 'custom' }
    ] as const)('tracks a $source action as a $expected function', async ({ source, expected }) => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});
        executeAction.mockResolvedValue({
            logCtx: undefined,
            functionSource: source,
            result: Err(new ActionExecutionError({ code: 'action_failed', message: 'boom' }))
        });

        await execute('read_doc');

        expect(track).toHaveBeenCalledWith(expect.objectContaining({ eventProperties: expect.objectContaining({ function_source: expected }) }));
    });

    it('tracks the version of the action that ran', async () => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});
        executeAction.mockResolvedValue({
            logCtx: undefined,
            functionSource: 'catalog',
            functionVersion: '1.0.1',
            result: Err(new ActionExecutionError({ code: 'action_failed', message: 'boom' }))
        });

        await execute('read_doc');

        expect(track).toHaveBeenCalledWith(expect.objectContaining({ eventProperties: expect.objectContaining({ function_version: '1.0.1' }) }));
    });

    it('tracks the version of an invoked tool', async () => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});
        vi.spyOn(toolService, 'resolveTool').mockResolvedValue(Ok(TOOL));

        await execute('read_doc', { input: { id: '1' } });

        expect(track).toHaveBeenCalledWith(expect.objectContaining({ eventProperties: expect.objectContaining({ function_version: '9f86d081884c7d65' }) }));
    });

    it('tracks the source of an invoked tool', async () => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});
        vi.spyOn(toolService, 'resolveTool').mockResolvedValue(Ok({ ...TOOL, source: 'standalone' }));

        await execute('read_doc', { input: { id: '1' } });

        expect(track).toHaveBeenCalledWith(expect.objectContaining({ eventProperties: expect.objectContaining({ function_source: 'custom' }) }));
    });

    it('tracks the source of a disabled tool', async () => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});
        vi.spyOn(toolService, 'resolveTool').mockResolvedValue(Ok({ kind: 'missing', source: 'catalog' }));

        await execute('read_doc');

        expect(track).toHaveBeenCalledWith(
            expect.objectContaining({ eventProperties: expect.objectContaining({ error_code: 'tool_not_in_session', function_source: 'catalog' }) })
        );
    });

    it('refuses a disabled tool rather than running the action it shadows', async () => {
        vi.spyOn(toolService, 'resolveTool').mockResolvedValue(Ok({ kind: 'missing', source: 'repo' }));

        const result = await execute('read_doc');

        expect(errorOf(result).message).toBe(
            "Tool 'read_doc' is not available on integration 'notion'. Use another tool for the task, or tell the user it cannot be done."
        );
        expect(codeOf(result)).toBe('tool_not_in_session');
        expect(invokeFunction).not.toHaveBeenCalled();
        expect(executeAction).not.toHaveBeenCalled();
    });

    it.each(['', '.'])('returns invalid action input as a correctable error (suffix=%j)', async (suffix) => {
        executeAction.mockResolvedValue({
            logCtx: undefined,
            result: Err(new McpActionInputError(`Invalid input: input must be object${suffix}`))
        });
        const result = await execute('read_doc', { input: '{"id":"1"}' });
        expect(codeOf(result)).toBe('invalid_input');
        expect(errorOf(result).message).toContain('input must be object');
        expect(errorOf(result).message).toContain('input must be object. Correct the input');
        expect(errorOf(result).message).not.toContain('..');
    });

    it('refuses an integration that was deleted after the session was created', async () => {
        executeAction.mockResolvedValue({
            logCtx: undefined,
            result: Err(new ActionExecutionError({ code: 'unknown_provider', message: 'Failed to find provider' }))
        });

        const result = await execute('read_doc');

        expect(codeOf(result)).toBe('unknown_integration');
        expect(invokeFunction).not.toHaveBeenCalled();
    });

    it.each<{ code: FunctionInvocationErrorCode; cause?: unknown; expected: string | undefined }>([
        { code: 'connection_not_found', expected: 'connection_deleted' },
        { code: 'function_not_found', expected: 'tool_not_in_session' },
        { code: 'function_disabled', expected: 'tool_not_in_session' },
        { code: 'invalid_invocation', expected: 'tool_not_in_session' },
        { code: 'validation_error', expected: 'invalid_input' },
        { code: 'function_failed', cause: new NangoError('function_failure'), expected: 'tool_failed' },
        { code: 'server_error', expected: undefined }
    ])('maps a tool $code to $expected', async ({ code, cause, expected }) => {
        vi.spyOn(toolService, 'resolveTool').mockResolvedValue(Ok(TOOL));
        invokeFunction.mockResolvedValue({ logCtx: undefined, result: Err(functionInvokeError(code, { cause })) });

        const result = await execute('read_doc');

        expect(codeOf(result)).toBe(expected);
        if (!expected) {
            expect(errorOf(result)).toBeInstanceOf(InternalMcpError);
        }
    });

    it('tells the agent which part of its input a tool rejected', async () => {
        vi.spyOn(toolService, 'resolveTool').mockResolvedValue(Ok(TOOL));
        invokeFunction.mockResolvedValue({
            logCtx: undefined,
            result: Err(functionInvokeError('validation_error', { errors: [{ path: '/id', message: 'must be string' }] }))
        });

        const result = await execute('read_doc');

        expect(errorOf(result).message).toBe(
            'Tool \'read_doc\' on integration \'notion\' rejected its input: [{"path":"/id","message":"must be string"}]. Correct the input and call it again.'
        );
    });
});

describe('nango_execute', () => {
    beforeEach(() => {
        executeAction.mockReset().mockResolvedValue({ logCtx: undefined, result: Ok({ data: { ok: true } }) });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('addresses a tool by the one name, and never by integration plus action', async () => {
        const result = await executeTool.handler({ tool: 'notion__read_doc', input: { id: '1' }, ...PURPOSE }, context());

        expect(result.isOk()).toBe(true);
        expect(executeAction).toHaveBeenCalledWith(expect.objectContaining({ providerConfigKey: 'notion', actionName: 'read_doc', input: { id: '1' } }));
    });

    it('reaches a searchable tool, which no listing ever named', async () => {
        const result = await executeTool.handler({ tool: 'notion__upsert_doc', ...PURPOSE }, context());

        expect(result.isOk()).toBe(true);
        expect(executeAction).toHaveBeenCalledWith(expect.objectContaining({ actionName: 'upsert_doc' }));
    });

    it('logs the goal and the intent on the operation', async () => {
        await executeTool.handler({ tool: 'notion__read_doc', input: { id: '1' }, ...PURPOSE }, context());

        expect(executeAction).toHaveBeenCalledWith(expect.objectContaining({ logMeta: PURPOSE }));
    });

    it.each([['goal'], ['intent']])('rejects a call without its %s', async (field) => {
        const args: Record<string, unknown> = { tool: 'notion__read_doc', ...PURPOSE };
        delete args[field];

        const result = await executeTool.handler(args, context());

        expect(errorOf(result).message).toContain('Invalid nango_execute arguments');
        expect(codeOf(result)).toBe('invalid_input');
        expect(executeAction).not.toHaveBeenCalled();
    });

    it('tracks which argument made a call invalid', async () => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});

        await executeTool.handler({ tool: 'notion__read_doc', goal: PURPOSE.goal }, context());

        expect(track).toHaveBeenCalledWith(
            expect.objectContaining({ eventProperties: expect.objectContaining({ error_code: 'invalid_input', invalid_arguments: 'intent: invalid_type' }) })
        );
    });

    it('tracks which argument made a direct call invalid', async () => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});
        const ctx = context();
        const tool = ctx.callable.get('notion__read_doc')!;

        await executeDirectToolCall({ name: 'notion__read_doc', tool, args: { goal: PURPOSE.goal, intent: 7 }, context: ctx });

        expect(track).toHaveBeenCalledWith(
            expect.objectContaining({
                eventProperties: expect.objectContaining({ tool_name: 'read_doc', error_code: 'invalid_input', invalid_arguments: 'intent: invalid_type' })
            })
        );
        expect(executeAction).not.toHaveBeenCalled();
    });

    it('rejects the old integration plus tool shape rather than silently ignoring it', async () => {
        const result = await executeTool.handler({ integration: 'notion', tool: 'read_doc', ...PURPOSE }, context());

        expect(errorOf(result).message).toContain('Invalid nango_execute arguments');
        expect(codeOf(result)).toBe('invalid_input');
        expect(executeAction).not.toHaveBeenCalled();
    });

    // A name carries no integration to fall back on, so the message has to point somewhere.
    it('points an unknown name at tool search when the session has it', async () => {
        const result = await executeTool.handler({ tool: 'notion__delete_doc', ...PURPOSE }, context());

        expect(errorOf(result)).toBeInstanceOf(PublicMcpError);
        expect(errorOf(result).message).toBe(
            "Tool 'notion__delete_doc' is not one of this session's tools. Use nango_tool_search to find one, or call a tool by the name it is listed under."
        );
        expect(codeOf(result)).toBe('tool_not_in_session');
        expect(executeAction).not.toHaveBeenCalled();
    });

    it('keeps the goal and the intent when the name matches no tool', async () => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});

        await executeTool.handler({ tool: 'notion__delete_doc', ...PURPOSE }, context());

        expect(track).toHaveBeenCalledWith(
            expect.objectContaining({
                name: 'agents:tool_call_complete',
                eventProperties: expect.objectContaining({ error_code: 'tool_not_in_session', ...PURPOSE })
            })
        );
    });

    it('does not point at tool search when the session turned it off', async () => {
        const withoutSearch = {
            ...context(),
            session: {
                ...context().session,
                metaTools: { nangoToolSearch: false, nangoExecute: true, nangoProxy: false, nangoCreateConnection: { enabled: false, tags: {} } }
            }
        };

        const result = await executeTool.handler({ tool: 'notion__delete_doc', ...PURPOSE }, withoutSearch);

        expect(errorOf(result).message).toBe("Tool 'notion__delete_doc' is not one of this session's tools. Call a tool by the name it is listed under.");
    });
});

describe('nango_execute naming a meta tool', () => {
    const withMetaTools = (metaTools: Partial<AgentSessionMetaTools>): AgentSessionMcpContext => {
        const ctx = context();
        return { ...ctx, session: { ...ctx.session, metaTools: { ...ctx.session.metaTools, ...metaTools } } };
    };

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('runs nango_query_result, with the goal and the intent from nango_execute', async () => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});

        await callAgentSessionTool({
            metric: 'test',
            accountId: 1,
            run: async () =>
                await executeTool.handler(
                    { tool: 'nango_query_result', input: { result_id: 'not-a-result-id', code: 'return result.length' }, ...PURPOSE },
                    withMetaTools({ nangoQueryResult: true })
                )
        });

        expect(track).toHaveBeenCalledWith(
            expect.objectContaining({
                name: 'agents:tool_call_complete',
                eventProperties: expect.objectContaining({
                    meta_tool: 'nango_query_result',
                    called_through: 'nango_execute',
                    error_code: 'result_not_found',
                    ...PURPOSE
                })
            })
        );
    });

    it('keeps the goal and the intent given to nango_execute over any in the input', async () => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});

        await executeTool.handler(
            { tool: 'nango_query_result', input: { result_id: 'not-a-result-id', code: 'return 1', goal: 'other goal', intent: 'other intent' }, ...PURPOSE },
            withMetaTools({ nangoQueryResult: true })
        );

        expect(track).toHaveBeenCalledWith(expect.objectContaining({ eventProperties: expect.objectContaining(PURPOSE) }));
    });

    it("reports nango_query_result's own arguments when the input does not fit them", async () => {
        const result = await executeTool.handler(
            { tool: 'nango_query_result', input: { result_id: 'r' }, ...PURPOSE },
            withMetaTools({ nangoQueryResult: true })
        );

        expect(errorOf(result).message).toContain('Invalid nango_query_result arguments');
        expect(codeOf(result)).toBe('invalid_input');
    });

    it('does not run nango_query_result when the session turned it off', async () => {
        const result = await executeTool.handler(
            { tool: 'nango_query_result', input: { result_id: 'r', code: 'return 1' }, ...PURPOSE },
            withMetaTools({ nangoQueryResult: false })
        );

        expect(codeOf(result)).toBe('tool_not_in_session');
    });

    // Each meta tool's schema rejects keys it does not take, so only the purpose it takes is passed on.
    it.each([
        ['nango_tool_search', toolSearchTool, { queries: ['list calendar events'] }, { goal: PURPOSE.goal }],
        ['nango_proxy', proxyTool, { integration: 'notion', method: 'GET', path: '/v1/pages' }, PURPOSE],
        ['nango_create_connection', createConnectionTool, { integration: 'notion' }, {}]
    ])('runs %s with the purpose it takes', async (_name, metaTool, input, purpose) => {
        const handler = vi.spyOn(metaTool, 'handler').mockResolvedValue(Ok({ ok: true }));
        const ctx = withMetaTools({ nangoProxy: true, nangoCreateConnection: { enabled: true, tags: {} } });

        const result = await executeTool.handler({ tool: metaTool.name, input, ...PURPOSE }, ctx);

        expect(result.unwrap()).toStrictEqual({ ok: true });
        expect(handler).toHaveBeenCalledWith({ ...input, ...purpose }, expect.objectContaining({ session: ctx.session }));
        expect(executeAction).not.toHaveBeenCalled();
    });

    it('tells the agent nango_execute cannot run itself', async () => {
        const result = await executeTool.handler({ tool: 'nango_execute', input: { tool: 'notion__read_doc' }, ...PURPOSE }, context());

        expect(errorOf(result).message).toBe('nango_execute cannot run itself. Call nango_execute with the name of the tool you want to run.');
        expect(codeOf(result)).toBe('meta_tool_not_executable');
        expect(executeAction).not.toHaveBeenCalled();
    });

    it('treats a meta tool the session turned off as unknown', async () => {
        const result = await executeTool.handler({ tool: 'nango_proxy', input: {}, ...PURPOSE }, context());

        expect(codeOf(result)).toBe('tool_not_in_session');
    });
});
