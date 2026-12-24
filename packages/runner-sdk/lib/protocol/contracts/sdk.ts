import * as z from 'zod';

import { jsonValueSchema } from './json.js';

import type { RpcMethods } from './methods.js';

export const sdkMethods = {
    'log.write': {
        params: z.strictObject({
            entries: z.array(
                z.strictObject({
                    level: z.enum(['debug', 'info', 'warn', 'error']),
                    message: z.string(),
                    metadata: jsonValueSchema.exactOptional()
                })
            )
        }),
        result: z.null()
    }
};

export type SdkMethods = RpcMethods<typeof sdkMethods>;
