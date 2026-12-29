import tracer from 'dd-trace';

import { Err, Ok } from '@nangohq/utils';

import { trackAgentSessionToolCall } from '../../../../services/agentSessionAnalytics.service.js';
import { AGENT_SESSION_TAG_KEY, resolveSessionConnection } from '../../../../services/agentSessionConnections.service.js';
import { createConnectionToolDefinition } from '../../../../services/agentSessionToolCatalog.service/index.js';
import * as connectSessionService from '../../../../services/connectSession.service.js';
import { publishToolCallUsage } from '../../../../services/toolCallUsage.service.js';
import { PublicMcpError } from '../../../mcp/utils.js';
import { connectionDeletedError } from '../sessionConnectionErrors.js';
import { invalidArgumentsOf, makeAgentSessionMcpTool } from '../sessionTool.js';
import { isCapped, makeCappedError } from '../toolCallCap.js';

import type { CreateConnectionOutput } from '../../../../services/agentSessionToolCatalog.service/index.js';
import type { Result } from '@nangohq/utils';
import type { Span } from 'dd-trace';

export const createConnectionTool = makeAgentSessionMcpTool({
    ...createConnectionToolDefinition,
    onInvalidArguments: ({ session }, { error }) => {
        trackAgentSessionToolCall({ metaTool: 'nango_create_connection', session, errorCode: 'invalid_input', invalidArguments: invalidArgumentsOf(error) });
    },
    async handler({ args, account, environment, plan, session }) {
        const integrationId = args.integration;

        const track = (errorCode?: string) => {
            trackAgentSessionToolCall({ metaTool: 'nango_create_connection', session, integrationId, ...(errorCode ? { errorCode } : {}) });
        };

        const integration = Object.hasOwn(session.compiledToolset, integrationId) ? session.compiledToolset[integrationId] : undefined;
        if (!integration) {
            track('unknown_integration');
            return Err(
                new PublicMcpError(
                    `Integration '${integrationId}' is not one of this session's integrations, so it cannot be connected here. Use one this session has.`,
                    { code: 'unknown_integration', integrationId }
                )
            );
        }

        const existing = await resolveSessionConnection({ session, integrationId });
        if (existing && !args.reconnect) {
            track('already_connected');
            return Err(
                new PublicMcpError(
                    `Integration '${integrationId}' is already connected in this session. You can already call its tools. If the user needs to authorise it again, for example because a tool is missing a permission or its credentials expired, call this again with reconnect set to true.`,
                    { code: 'already_connected', integrationId }
                )
            );
        }

        if (await isCapped(plan)) {
            track('plan_limit');
            return Err(makeCappedError({ integrationId }));
        }

        return await tracer.trace<Promise<Result<CreateConnectionOutput>>>('server.mcp.agentSession.createConnection', async (span: Span) => {
            span.setTag('nango.agentSessionId', session.id)
                .setTag('nango.accountId', account.id)
                .setTag('nango.environmentId', environment.id)
                .setTag('nango.providerConfigKey', integrationId)
                .setTag('nango.reconnect', Boolean(existing));

            const created = await connectSessionService.createConnectSession({
                account,
                environment,
                plan,
                isPreview: false,
                endUser: null,
                integrationsConfigDefaults: undefined,
                overrides: undefined,
                webhookUrlOverride: undefined,
                // A reconnect keeps the connection's own tags, which carry the session binding when the agent created it.
                ...(existing
                    ? { reconnect: { connectionId: existing.connectionId, integrationId } }
                    : {
                          tags: { ...session.metaTools.nangoCreateConnection.tags, [AGENT_SESSION_TAG_KEY]: session.id },
                          allowedIntegrations: [integrationId]
                      })
            });

            if (created.isErr() && created.error.code === 'connection_not_found') {
                track('connection_deleted');
                return Err(connectionDeletedError(integrationId));
            }

            if (created.isErr() && created.error.code === 'resource_capped') {
                track('resource_capped');
                return Err(
                    new PublicMcpError(
                        `Integration '${integrationId}' cannot be connected because the account has reached the connection limit of its plan. Trying again will not help, so tell the user.`,
                        { code: 'resource_capped', integrationId }
                    )
                );
            }

            if (created.isErr()) {
                span.setTag('nango.error', created.error);
                const { code, message, retryable } = created.error;
                track(code);
                const advice = retryable
                    ? 'Trying once more is reasonable, and tell the user if it keeps failing.'
                    : 'Trying again will not help, so tell the user.';
                return Err(new PublicMcpError(`The connect link for '${integrationId}' could not be created: ${message} ${advice}`, { code, integrationId }));
            }

            track();

            publishToolCallUsage({
                account,
                environment,
                toolName: 'nango_create_connection',
                integrationId,
                connectionId: ''
            });

            return Ok({
                guidance: `Give this link to the user and wait. They open it and authorise ${integration.provider}, which is something only they can do. Once they say they are done, call the tool you wanted and it will run on the ${existing ? 'reauthorised' : 'new'} connection.`,
                integration: integrationId,
                provider: integration.provider,
                connect_url: created.value.connectLink,
                expires_at: created.value.expiresAt.toISOString()
            });
        });
    }
});
