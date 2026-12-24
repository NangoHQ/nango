import * as z from 'zod';

import { jsonValueSchema } from './json.js';

import type { RpcMethods } from './methods.js';

export const executionMethods = {
    'execution.execute': {
        params: z.strictObject({
            mode: z.literal('sdk'),
            code: z.string(),
            trigger: z.unknown(),
            context: z.strictObject({
                kind: z.literal('function'),
                accountId: z.number(),
                environmentName: z.string(),
                connection: z.strictObject({
                    connectionId: z.string(),
                    providerConfigKey: z.string(),
                    provider: z.string()
                })
            })
        }),
        result: z.strictObject({ output: jsonValueSchema.exactOptional() })
    }
};

export type ExecutionMethods = RpcMethods<typeof executionMethods>;
