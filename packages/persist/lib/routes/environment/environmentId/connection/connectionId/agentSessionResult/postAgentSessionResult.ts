import { records, format as recordsFormatter } from '@nangohq/records';
import { agentSessionResultModel, agentSessionResultRecord } from '@nangohq/shared';
import { validateRequest } from '@nangohq/utils';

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
    Error: ApiError<'post_agent_session_result_failed'>;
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

    // The model is built here and never taken from the caller, so this route can only write agent session results.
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

    res.status(204).send();
};

export const route: Route<PostAgentSessionResult> = { path, method };

export const routeHandler: RouteHandler<PostAgentSessionResult, AuthLocals> = {
    method,
    path,
    validate,
    handler
};
