import tracer from 'dd-trace';

import { Err, getLogger, Ok } from '@nangohq/utils';

import { executeAction } from '../../../services/action.service.js';
import { defineManagementMcpTool } from '../managementTool.js';
import { InternalMcpError } from '../utils.js';
import { actionExecutionErrorToMcp } from './errors.js';
import { triggerActionArgumentsSchema, triggerActionOutputSchema } from './schema.js';

import type { ManagementMcpTool } from '../managementTool.js';
import type { TriggerActionOutput } from './schema.js';

const logger = getLogger('Server.MCP.Actions');

export const triggerActionTool: ManagementMcpTool<TriggerActionOutput> = defineManagementMcpTool<typeof triggerActionArgumentsSchema, TriggerActionOutput>({
    name: 'actions_trigger',
    title: 'Trigger Action',
    description:
        'Triggers an action synchronously for a connection and returns its result in the data field. The MCP request may time out within 90 seconds without canceling the action, which may continue for up to 15 minutes. After a timeout, the tool cannot return the result or an action ID; retrying executes the action again.',
    inputSchema: triggerActionArgumentsSchema,
    outputSchema: triggerActionOutputSchema,
    requiredScopes: { every: ['environment:tools:call'] },
    audit: { kind: 'no-audit', reason: 'non-auditable' },
    annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true
    },
    async handler({ args, account, environment }) {
        return await tracer.trace('server.mcp.triggerAction', async (span) => {
            const execution = await executeAction({
                account,
                environment,
                connectionId: args.connection_id,
                providerConfigKey: args.integration_id,
                actionName: args.action_name,
                input: args.input,
                rejectStringInput: true,
                isAsync: false,
                retryMax: 0,
                span
            });

            if (execution.result.isErr()) {
                return Err<TriggerActionOutput>(actionExecutionErrorToMcp(execution.result.error));
            }

            const output = triggerActionOutputSchema.safeParse(execution.result.value);
            if (!output.success) {
                logger.error('Orchestrator returned an invalid synchronous action response; expected a top-level data field containing a JSON value', {
                    issues: output.error.issues
                });
                return Err<TriggerActionOutput>(new InternalMcpError());
            }

            return Ok(output.data);
        });
    }
});
