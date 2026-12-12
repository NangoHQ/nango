import tracer from 'dd-trace';

import db from '@nangohq/database';
import { logContextGetter, OtlpSpan } from '@nangohq/logs';
import { functionLookupService, inlineFunctionService } from '@nangohq/shared';
import { Err, getLogger, Ok } from '@nangohq/utils';

import { envs } from '../../../../env.js';
import { trackAgentSessionToolCall } from '../../../../services/agentSessionAnalytics.service.js';
import { resolveSessionConnection } from '../../../../services/agentSessionConnections.service.js';
import { decodeResultId, formatMegabytes, storedResultExists, storeResult } from '../../../../services/agentSessionResults.service.js';
import { queryResultToolDefinition } from '../../../../services/agentSessionToolCatalog.service/index.js';
import { getOrchestrator } from '../../../../utils/utils.js';
import { InternalMcpError, PublicMcpError } from '../../../mcp/utils.js';
import { invalidArgumentsOf, makeAgentSessionMcpTool } from '../sessionTool.js';
import { outputTooLargeError, queryRunErrorToMcp, resultNotFoundError } from './errors.js';

import type { Result } from '@nangohq/utils';
import type { Span } from 'dd-trace';

const logger = getLogger('Server.MCP.AgentSession.QueryResult');

// The orchestrator gives a synchronous function run 2 minutes.
const RUN_TIMEOUT_MS = 2 * 60 * 1000;

export const queryResultTool = makeAgentSessionMcpTool({
    ...queryResultToolDefinition,
    onInvalidArguments: ({ session }, { error }) => {
        trackAgentSessionToolCall({ metaTool: 'nango_query_result', session, errorCode: 'invalid_input', invalidArguments: invalidArgumentsOf(error) });
    },
    async handler({ args, account, environment, plan, session }) {
        const queried = decodeResultId(args.result_id);
        const track = (properties: { integrationId?: string; logOperationId?: string | undefined; errorCode?: string | undefined; runDurationMs?: number }) => {
            trackAgentSessionToolCall({
                metaTool: 'nango_query_result',
                session,
                goal: args.goal,
                intent: args.intent,
                queriedResultId: args.result_id,
                queriedResultSizes: queried?.sizes,
                codeLength: args.code.length,
                ...properties
            });
        };

        const maxLength = inlineFunctionService.maxInlineFunctionCodeLength;
        if (args.code.length > maxLength) {
            track({ errorCode: 'code_too_long' });
            return Err(
                new PublicMcpError(
                    `The code is ${args.code.length} characters, over the limit of ${maxLength}. Shorten it and call nango_query_result again.`,
                    {
                        code: 'code_too_long'
                    }
                )
            );
        }

        const connection = queried ? await resolveSessionConnection({ session, integrationId: queried.integrationId }) : null;
        if (!queried || !connection) {
            track({ errorCode: 'result_not_found' });
            return Err(resultNotFoundError());
        }
        const { integrationId } = connection;

        const exists = await storedResultExists({ session, connection, recordId: queried.recordId, plan });
        if (exists.isErr()) {
            logger.error('Failed to look up the stored result for an agent session query', { error: exists.error });
            track({ integrationId, errorCode: 'internal_error' });
            return Err(new InternalMcpError());
        }
        if (!exists.value) {
            track({ integrationId, errorCode: 'result_not_found' });
            return Err(resultNotFoundError());
        }

        return await tracer.trace<Promise<Result<unknown>>>('server.mcp.agentSession.queryResult', async (span: Span) => {
            span.setTag('nango.agentSessionId', session.id)
                .setTag('nango.accountId', account.id)
                .setTag('nango.environmentId', environment.id)
                .setTag('nango.providerConfigKey', integrationId);

            const created = await inlineFunctionService.create(db.knex, {
                environmentId: environment.id,
                agentSessionId: session.id,
                code: args.code,
                resultRecordId: queried.recordId
            });
            if (created.isErr()) {
                span.setTag('nango.error', created.error);
                logger.error('Failed to create the inline function for an agent session query', { error: created.error });
                track({ integrationId, errorCode: 'internal_error' });
                return Err(new InternalMcpError());
            }

            const logCtx = await logContextGetter.create(
                {
                    operation: { type: 'agent_session', action: 'query_result' },
                    expiresAt: new Date(Date.now() + RUN_TIMEOUT_MS).toISOString(),
                    actor: { kind: 'session', id: session.id }
                },
                {
                    account,
                    environment,
                    integration: { id: connection.configId, name: integrationId, provider: connection.provider },
                    connection: { id: connection.internalConnectionId, name: connection.connectionId },
                    syncConfig: { name: functionLookupService.INLINE_FUNCTION_NAME },
                    meta: { goal: args.goal, intent: args.intent }
                }
            );
            logCtx.attachSpan(new OtlpSpan(logCtx.operation));

            const runStartedAt = Date.now();
            const run = await getOrchestrator().invokeFunction({
                environment,
                connection: {
                    id: connection.internalConnectionId,
                    connection_id: connection.connectionId,
                    provider_config_key: integrationId,
                    environment_id: environment.id
                },
                functionUuid: created.value.uuid,
                trigger: { kind: 'invoke', input: null, connection: { connectionId: connection.connectionId, integrationId } },
                async: false,
                retryMax: 0,
                maxConcurrency: 0,
                logCtx
            });

            const runDurationMs = Date.now() - runStartedAt;

            if (run.isErr()) {
                span.setTag('nango.error', run.error);
                void logCtx.error(run.error.message, { error: run.error });
                void logCtx.failed();
                const error = queryRunErrorToMcp(run.error);
                track({ integrationId, logOperationId: logCtx.id, runDurationMs, errorCode: error instanceof PublicMcpError ? error.code : 'internal_error' });
                return Err(error);
            }
            const output = 'data' in run.value ? run.value.data : null;

            // The output is what the agent asked for, so it is never truncated: a truncated one would only send the
            // agent back here for the same output. It is stored as a result of its own, so the agent can run code
            // over it in turn, and one over the stored limit is rejected.
            const stored = await storeResult({
                environmentId: environment.id,
                plan,
                session,
                connection,
                toolName: 'nango_query_result',
                data: output,
                logOperationId: logCtx.id,
                returnInFull: true
            });
            if (stored.kind === 'over_stored_limit') {
                const limit = formatMegabytes(envs.AGENT_SESSION_RESULT_STORED_MAX_BYTES);
                const outputBytes = Buffer.byteLength(JSON.stringify(output ?? null), 'utf8');
                void logCtx.error(`The code returned ${outputBytes} bytes, over the ${limit} that can be stored`);
                void logCtx.failed();
                track({ integrationId, logOperationId: logCtx.id, runDurationMs, errorCode: 'output_too_large' });
                return Err(outputTooLargeError(limit));
            }

            void logCtx.success();
            track({ integrationId, logOperationId: logCtx.id, runDurationMs });
            return Ok(stored.result);
        });
    }
});
