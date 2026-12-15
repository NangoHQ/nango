import type { JsonValue } from './json.js';
import type * as z from 'zod';

export type RpcMethodDefinitions<Definitions> = { [Name in keyof Definitions]: { params: z.ZodType; result: z.ZodType<JsonValue, JsonValue> } };

export type RpcMethods<Definitions extends RpcMethodDefinitions<Definitions>> = {
    [Name in keyof Definitions]: {
        params: z.input<Definitions[Name]['params']>;
        result: z.output<Definitions[Name]['result']>;
    };
};
