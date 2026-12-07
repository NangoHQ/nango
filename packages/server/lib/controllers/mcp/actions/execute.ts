import { configService, resolveLegacyAction } from '@nangohq/shared';
import { Err, getLogger } from '@nangohq/utils';

import { ActionExecutionError, executeAction } from '../../../services/action.service.js';
import { rejectsStringInput } from '../inputValidation.js';

import type { ActionExecution, ActionExecutionSuccess } from '../../../services/action.service.js';
import type { ResolvedLegacyAction } from '@nangohq/shared';
import type { Result } from '@nangohq/types';

const logger = getLogger('Server.MCP.Actions');

export class McpActionInputError extends Error {
    readonly code = 'invalid_input';
    readonly nangoError = undefined;
    readonly detail = 'input must not be a string';

    constructor() {
        super('Invalid input: input must not be a string. Pass a JSON value matching the input schema.');
    }
}

export type McpActionExecutionError = ActionExecutionError | McpActionInputError;
export type McpActionExecution = Omit<ActionExecution, 'result'> & { result: Result<ActionExecutionSuccess, McpActionExecutionError> };

/** Reject a JSON-encoded string sent in place of structured input, then run the unchanged legacy action executor. */
export async function executeMcpAction({
    resolvedAction,
    ...args
}: Parameters<typeof executeAction>[0] & {
    resolvedAction?: Exclude<ResolvedLegacyAction, { kind: 'missing' }>;
}): Promise<McpActionExecution> {
    if (typeof args.input !== 'string') return await executeAction(args);

    try {
        let action = resolvedAction;
        if (!action) {
            const integration = await configService.getProviderConfig(args.providerConfigKey, args.environment.id);
            if (!integration) return await executeAction(args);
            const resolved = await resolveLegacyAction({
                accountUuid: args.account.uuid,
                environmentId: args.environment.id,
                integration,
                name: args.actionName
            });
            if (resolved.kind === 'missing') return await executeAction(args);
            action = resolved;
        }
        if (action.kind === 'deployed' && !action.config.enabled) return await executeAction(args);

        if (rejectsStringInput(action)) {
            return {
                logCtx: undefined,
                functionSource: action.kind === 'deployed' ? action.config.source : 'catalog',
                result: Err(new McpActionInputError())
            };
        }
        return await executeAction(args);
    } catch (err) {
        logger.error('Failed to validate MCP action input', { err });
        return { logCtx: undefined, result: Err(new ActionExecutionError({ code: 'internal_error', message: 'Failed to run action' })) };
    }
}
