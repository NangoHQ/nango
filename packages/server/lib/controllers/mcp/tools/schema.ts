import * as z from 'zod/v4';

import { connectionIdSchema, scriptNameSchema } from '../../../helpers/validation.js';
import { functionIntegrationIdSchema } from '../../functions/validation.js';
import { toolInputSchema } from '../input.js';

export const callToolArgumentsSchema = z
    .object({
        integration_id: functionIntegrationIdSchema,
        connection_id: connectionIdSchema,
        name: scriptNameSchema,
        input: toolInputSchema
    })
    .strict();

export const callToolOutputSchema = z.object({ data: z.json() }).strict();

export type CallToolOutput = z.infer<typeof callToolOutputSchema>;
