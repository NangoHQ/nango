import * as z from 'zod';

const paramsSchema = z
    .object({
        environmentId: z.coerce.number().int().positive(),
        nangoConnectionId: z.coerce.number().int().positive(),
        sessionId: z.uuid()
    })
    .strict();

const getQuerySchema = z
    .object({
        recordId: z.uuid()
    })
    .strict();

const postQuerySchema = z
    .object({
        recordId: z.uuid(),
        toolName: z.string().min(1).max(255)
    })
    .strict();

export const getAgentSessionResultRequestParser = {
    parseParams: (data: unknown) => paramsSchema.parse(data),
    parseQuery: (data: unknown) => getQuerySchema.parse(data)
};

/** The body is the result itself, any JSON value, so it is not parsed here. */
export const postAgentSessionResultRequestParser = {
    parseBody: (data: unknown) => data as Record<string, unknown>,
    parseParams: (data: unknown) => paramsSchema.parse(data),
    parseQuery: (data: unknown) => postQuerySchema.parse(data)
};
