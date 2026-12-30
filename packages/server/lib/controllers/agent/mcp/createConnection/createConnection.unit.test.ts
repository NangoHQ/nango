import { afterEach, describe, expect, it, vi } from 'vitest';

import { connectionService, productTracking, pubsub } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import * as agentSessionService from '../../../../services/agentSession.service.js';
import { buildSessionTools } from '../../../../services/agentSessionToolCatalog.service/index.js';
import * as connectSessionService from '../../../../services/connectSession.service.js';
import { capping } from '../../../../utils/usage.js';
import { PublicMcpError } from '../../../mcp/utils.js';
import { createConnectionTool } from './createConnection.js';

import type { AgentSessionMcpContext } from '../sessionTool.js';
import type {
    AgentSession,
    AgentSessionCompiledToolset,
    AgentSessionCreateConnectionConfig,
    AgentSessionResolvedConnections,
    DBEnvironment,
    DBTeam
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';

const TOOLSET: AgentSessionCompiledToolset = {
    notion: { provider: 'notion', pinned: [{ name: 'read_doc', description: 'read a doc' }], searchable: [] },
    // In the toolset with no connection resolved for it, which is the only thing worth connecting.
    slack: { provider: 'slack', pinned: [], searchable: [] }
};

const CONNECTIONS: AgentSessionResolvedConnections = {
    notion: { integrationId: 'notion', provider: 'notion', connectionId: 'notion-acme', internalConnectionId: 10, configId: 20 }
};

const SLACK_CREATED_IN_SESSION = { integrationId: 'slack', provider: 'slack', connectionId: 'slack-new', internalConnectionId: 12, configId: 22 };

const CONNECT_SESSION = {
    sessionId: 1,
    token: 'nango_connect_session_abc',
    connectLink: 'https://connect.nango.dev/abc',
    expiresAt: new Date('2026-09-22T10:00:00.000Z')
};

function context(createConnection: AgentSessionCreateConnectionConfig = { enabled: true, tags: {} }): AgentSessionMcpContext {
    const session: AgentSession = {
        id: 'session-1',
        environmentId: 42,
        accountId: 1,
        resolvedConnections: CONNECTIONS,
        compiledToolset: TOOLSET,
        metaTools: { nangoToolSearch: true, nangoExecute: true, nangoProxy: false, nangoCreateConnection: createConnection },
        expiresAt: new Date(),
        endedAt: null,
        endedReason: null,
        createdAt: new Date(),
        updatedAt: new Date()
    };

    return {
        account: { id: 1 } as DBTeam,
        environment: { id: 42, name: 'dev' } as DBEnvironment,
        plan: null,
        session,
        callable: buildSessionTools(session).callable
    };
}

async function callCreateConnection(args: Record<string, unknown>, createConnection?: AgentSessionCreateConnectionConfig) {
    return await createConnectionTool.handler(args, context(createConnection));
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

describe('createConnectionTool', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('is off unless the session enabled it', () => {
        expect(createConnectionTool.isEnabled(context({ enabled: false, tags: {} }).session.metaTools)).toBe(false);
        expect(createConnectionTool.isEnabled(context({ enabled: true, tags: {} }).session.metaTools)).toBe(true);
    });

    it('returns a connect link for an integration the session has no connection for', async () => {
        const createConnectSession = vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(Ok(CONNECT_SESSION));
        vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);

        const result = await callCreateConnection({ integration: 'slack' });

        expect(result.isOk()).toBe(true);
        expect(result.unwrap()).toMatchObject({
            integration: 'slack',
            provider: 'slack',
            connect_url: 'https://connect.nango.dev/abc',
            expires_at: '2026-09-22T10:00:00.000Z'
        });
        expect(createConnectSession).toHaveBeenCalledWith(expect.objectContaining({ allowedIntegrations: ['slack'] }));
    });

    it('tags the connect session with the agent session, so the connection can be found again', async () => {
        const createConnectSession = vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(Ok(CONNECT_SESSION));
        vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);

        await callCreateConnection({ integration: 'slack' });

        expect(createConnectSession).toHaveBeenCalledWith(expect.objectContaining({ tags: { 'nango/agent_session': 'session-1' } }));
    });

    it('stamps the configured tags alongside the reserved one', async () => {
        const createConnectSession = vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(Ok(CONNECT_SESSION));
        vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);

        await callCreateConnection({ integration: 'slack' }, { enabled: true, tags: { enduser: '74' } });

        expect(createConnectSession).toHaveBeenCalledWith(expect.objectContaining({ tags: { enduser: '74', 'nango/agent_session': 'session-1' } }));
    });

    it('does not let a configured tag overwrite the reserved one', async () => {
        const createConnectSession = vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(Ok(CONNECT_SESSION));
        vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);

        await callCreateConnection({ integration: 'slack' }, { enabled: true, tags: { 'nango/agent_session': 'someone-elses-session' } });

        expect(createConnectSession).toHaveBeenCalledWith(expect.objectContaining({ tags: { 'nango/agent_session': 'session-1' } }));
    });

    it('refuses an integration outside the session toolset', async () => {
        const result = await callCreateConnection({ integration: 'github' });

        expect(codeOf(result)).toBe('unknown_integration');
        expect(errorOf(result).message).toContain("Integration 'github' is not one of this session's integrations");
    });

    it('refuses an integration the session already resolved a connection for', async () => {
        const result = await callCreateConnection({ integration: 'notion' });

        expect(codeOf(result)).toBe('already_connected');
    });

    it('refuses an integration the agent already connected during the session', async () => {
        mockSlackCreatedInSession();

        const result = await callCreateConnection({ integration: 'slack' });

        expect(codeOf(result)).toBe('already_connected');
    });

    it('points an already connected integration at reconnect', async () => {
        const result = await callCreateConnection({ integration: 'notion' });

        expect(errorOf(result).message).toContain('call this again with reconnect set to true');
    });

    describe('reconnect', () => {
        it('reauthorises the connection the session resolved', async () => {
            const createConnectSession = vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(Ok(CONNECT_SESSION));

            const result = await callCreateConnection({ integration: 'notion', reconnect: true });

            expect(result.unwrap()).toMatchObject({ integration: 'notion', connect_url: 'https://connect.nango.dev/abc' });
            const params = createConnectSession.mock.calls[0]?.[0];
            expect(params?.reconnect).toStrictEqual({ connectionId: 'notion-acme', integrationId: 'notion' });
            // The connection keeps its own tags instead of getting the session's.
            expect(params?.tags).toBeUndefined();
        });

        it('reauthorises a connection the agent created', async () => {
            mockSlackCreatedInSession();
            const createConnectSession = vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(Ok(CONNECT_SESSION));

            await callCreateConnection({ integration: 'slack', reconnect: true });

            expect(createConnectSession).toHaveBeenCalledWith(expect.objectContaining({ reconnect: { connectionId: 'slack-new', integrationId: 'slack' } }));
        });

        it('creates a new connection when the integration has none yet', async () => {
            const createConnectSession = vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(Ok(CONNECT_SESSION));
            vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);

            await callCreateConnection({ integration: 'slack', reconnect: true });

            const params = createConnectSession.mock.calls[0]?.[0];
            expect(params?.reconnect).toBeUndefined();
            expect(params?.tags).toStrictEqual({ 'nango/agent_session': 'session-1' });
        });

        it('tells the agent a new session is needed when the connection was deleted', async () => {
            vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(
                Err(new connectSessionService.CreateConnectSessionError({ code: 'connection_not_found', message: 'gone' }))
            );

            const result = await callCreateConnection({ integration: 'notion', reconnect: true });

            expect(codeOf(result)).toBe('connection_deleted');
            expect(errorOf(result).message).toContain('a new session is needed');
        });
    });

    it('tells the agent to retry when the connect link could not be created', async () => {
        vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);
        vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(
            Err(new connectSessionService.CreateConnectSessionError({ code: 'session_creation_failed', message: 'nope' }))
        );

        const result = await callCreateConnection({ integration: 'slack' });

        expect(codeOf(result)).toBe('session_creation_failed');
        expect(errorOf(result).message).toContain('nope');
        expect(errorOf(result).message).toContain('Trying once more is reasonable');
    });

    it('tells the agent not to retry when the account is at its connection limit', async () => {
        vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);
        vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(
            Err(new connectSessionService.CreateConnectSessionError({ code: 'resource_capped', message: 'Reached maximum number of allowed connections.' }))
        );

        const result = await callCreateConnection({ integration: 'slack' });

        expect(codeOf(result)).toBe('resource_capped');
        expect(errorOf(result).message).toBe(
            "Integration 'slack' cannot be connected because the account has reached the connection limit of its plan. Trying again will not help, so tell the user."
        );
    });

    describe('usage', () => {
        it('records a connect link as a meta tool call on its integration', async () => {
            const publish = vi.spyOn(pubsub.publisher, 'publish').mockResolvedValue(Ok(undefined));
            vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(Ok(CONNECT_SESSION));
            vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);

            await callCreateConnection({ integration: 'slack' });

            expect(publish).toHaveBeenCalledExactlyOnceWith({
                subject: 'usage',
                type: 'usage.tool_calls',
                payload: {
                    value: 1,
                    properties: {
                        accountId: 1,
                        environmentId: 42,
                        environmentName: 'dev',
                        integrationId: 'slack',
                        connectionId: '',
                        toolName: 'nango_create_connection'
                    }
                }
            });
        });

        it('creates no connect link and records nothing when the account is at its tool call cap', async () => {
            const publish = vi.spyOn(pubsub.publisher, 'publish').mockResolvedValue(Ok(undefined));
            const createConnectSession = vi.spyOn(connectSessionService, 'createConnectSession');
            vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);
            const getStatus = vi.spyOn(capping, 'getStatus').mockResolvedValue({ isCapped: true, metrics: {} });

            const result = await callCreateConnection({ integration: 'slack' });

            expect(getStatus).toHaveBeenCalledWith(null, 'tool_calls');
            expect(codeOf(result)).toBe('plan_limit');
            expect(createConnectSession).not.toHaveBeenCalled();
            expect(publish).not.toHaveBeenCalled();
        });

        it('records nothing when the call is refused', async () => {
            const publish = vi.spyOn(pubsub.publisher, 'publish').mockResolvedValue(Ok(undefined));

            // The session only has notion and slack, so github is refused.
            await callCreateConnection({ integration: 'github' });

            expect(publish).not.toHaveBeenCalled();
        });

        it('records nothing when the connect link could not be created', async () => {
            const publish = vi.spyOn(pubsub.publisher, 'publish').mockResolvedValue(Ok(undefined));
            vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([]);
            vi.spyOn(connectSessionService, 'createConnectSession').mockResolvedValue(
                Err(new connectSessionService.CreateConnectSessionError({ code: 'session_creation_failed', message: 'nope' }))
            );

            await callCreateConnection({ integration: 'slack' });

            expect(publish).not.toHaveBeenCalled();
        });

        it('records nothing when the arguments are invalid', async () => {
            const publish = vi.spyOn(pubsub.publisher, 'publish').mockResolvedValue(Ok(undefined));

            await callCreateConnection({});

            expect(publish).not.toHaveBeenCalled();
        });
    });

    it('rejects a missing integration argument, and tracks it as the reason', async () => {
        const track = vi.spyOn(productTracking, 'track').mockImplementation(() => {});

        const result = await callCreateConnection({});

        expect(codeOf(result)).toBe('invalid_input');
        expect(track).toHaveBeenCalledWith(
            expect.objectContaining({
                eventProperties: expect.objectContaining({ error_code: 'invalid_input', invalid_arguments: 'integration: invalid_type' })
            })
        );
    });
});

function mockSlackCreatedInSession() {
    vi.spyOn(connectionService, 'groupConnectionMatchesByIntegration').mockResolvedValue([
        {
            integration_id: SLACK_CREATED_IN_SESSION.integrationId,
            provider: SLACK_CREATED_IN_SESSION.provider,
            match_count: 1,
            candidates: [
                {
                    id: SLACK_CREATED_IN_SESSION.internalConnectionId,
                    connection_id: SLACK_CREATED_IN_SESSION.connectionId,
                    config_id: SLACK_CREATED_IN_SESSION.configId,
                    tags: {}
                }
            ]
        }
    ]);
    vi.spyOn(agentSessionService, 'fillResolvedConnection').mockResolvedValue(
        Err(new agentSessionService.AgentSessionError({ code: 'not_found', message: 'ignored' }))
    );
}
