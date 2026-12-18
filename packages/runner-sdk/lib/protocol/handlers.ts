import { JsonRpcErrorCode } from './codes.js';
import { jsonValueSchema } from './contracts/json.js';

import type { RpcErrorCode } from './codes.js';
import type { JsonValue } from './contracts/json.js';
import type { RpcMethodDefinitions } from './contracts/methods.js';
import type * as z from 'zod';

type HandlerResult<Result> = Result | Promise<Result>;
type Invoke = (params: unknown) => HandlerResult<JsonValue>;

export type RpcHandlers<Definitions extends RpcMethodDefinitions<Definitions>> = {
    [Name in keyof Definitions]: (params: z.output<Definitions[Name]['params']>) => HandlerResult<z.input<Definitions[Name]['result']>>;
};

export interface RpcHandlerRegistry {
    get(method: string): Invoke | undefined;
}

export class RpcHandlerError extends Error {
    constructor(
        public readonly code: RpcErrorCode,
        message: string,
        public readonly data?: JsonValue
    ) {
        super(message);
    }
}

export function defineRpcHandlers<Definitions extends RpcMethodDefinitions<Definitions>>(
    methods: Definitions,
    handlers: RpcHandlers<Definitions>
): RpcHandlerRegistry {
    const registered = new Map<string, Invoke>();
    for (const method in methods) {
        if (!Object.hasOwn(methods, method)) {
            continue;
        }
        const schema: Definitions[typeof method]['params'] = methods[method].params;
        const resultSchema = methods[method].result;
        const handle = handlers[method];
        registered.set(method, async (value) => {
            let params: z.output<typeof schema>;
            try {
                params = schema.parse(value);
            } catch {
                throw new RpcHandlerError(JsonRpcErrorCode.InvalidParams, 'Invalid params');
            }
            const result = jsonValueSchema.parse(await handle(params));
            // Validate the wire value without sending any transformations applied by the schema.
            resultSchema.parse(result);
            return result;
        });
    }
    return { get: (method) => registered.get(method) };
}
