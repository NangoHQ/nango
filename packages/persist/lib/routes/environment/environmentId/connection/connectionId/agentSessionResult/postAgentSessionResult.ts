import db from '@nangohq/database';
import { records, format as recordsFormatter } from '@nangohq/records';
import { agentSessionResultModel, agentSessionResultRecord, isAgentSessionEnded } from '@nangohq/shared';
import { report, validateRequest } from '@nangohq/utils';

import { postAgentSessionResultRequestParser } from './validate.js';

import type { AuthLocals } from '../../../../../../middleware/auth.middleware.js';
import type { ApiError, Endpoint } from '@nangohq/types';
import type { EndpointRequest, EndpointResponse, Route, RouteHandler } from '@nangohq/utils';

type PostAgentSessionResult = Endpoint<{
    Method: typeof method;
    Path: typeof path;
    Params: {
        environmentId: number;
        nangoConnectionId: number;
        sessionId: string;
    };
    Querystring: {
        recordId: string;
        toolName: string;
    };
    // Any JSON value. Typed as an object only because an endpoint body has to be one.
    Body: Record<string, unknown>;
    Error: ApiError<'post_agent_session_result_failed' | 'agent_session_ended'>;
    Success: never;
}>;

const path = '/environment/:environmentId/connection/:nangoConnectionId/agent-session-result/:sessionId';
const method = 'POST';

const validate = validateRequest<PostAgentSessionResult>(postAgentSessionResultRequestParser);

const handler = async (req: EndpointRequest, res: EndpointResponse<PostAgentSessionResult, AuthLocals>) => {
    const {
        parsedParams: { environmentId, nangoConnectionId, sessionId },
        parsedQuery: { recordId, toolName },
        plan
    } = res.locals;

    const model = agentSessionResultModel(sessionId);
    const formatted = recordsFormatter.formatRecords({
        data: [agentSessionResultRecord({ recordId, toolName, data: req.body as unknown }) as never],
        connectionId: nangoConnectionId,
        model,
        syncJobId: 0
    });
    if (formatted.isErr()) {
        res.status(500).json({
            error: { code: 'post_agent_session_result_failed', message: `Failed to store agent session result: ${formatted.error.message}` }
        });
        return;
    }

    const upserted = await records.upsert({ records: formatted.value, connectionId: nangoConnectionId, environmentId, model, plan });
    if (upserted.isErr()) {
        res.status(500).json({
            error: { code: 'post_agent_session_result_failed', message: `Failed to store agent session result: ${upserted.error.message}` }
        });
        return;
    }

    // Checked after the write: cleanup deletes after setting ended_at, so either it removes this record or this check does.
    const ended = await isAgentSessionEnded(db.knex, { sessionId, environmentId });
    if (ended.isErr()) {
        // Nothing is deleted on a failed check: the session may be live, and its other results with it.
        report(ended.error, { agentSessionId: sessionId });
        res.status(500).json({
            error: { code: 'post_agent_session_result_failed', message: `Failed to store agent session result: ${ended.error.message}` }
        });
        return;
    }
    if (ended.value) {
        const deleted = await records.deleteRecords({ connectionId: nangoConnectionId, environmentId, model, mode: 'hard', plan });
        if (deleted.isErr()) {
            report(deleted.error, { agentSessionId: sessionId });
            res.status(500).json({
                error: { code: 'post_agent_session_result_failed', message: `Failed to delete the result of an ended agent session: ${deleted.error.message}` }
            });
            return;
        }
        res.status(410).json({ error: { code: 'agent_session_ended', message: 'The agent session has ended, so its result was not kept.' } });
        return;
    }

    res.status(204).send();
};

export const route: Route<PostAgentSessionResult> = { path, method };

export const routeHandler: RouteHandler<PostAgentSessionResult, AuthLocals> = {
    method,
    path,
    validate,
    handler
};
