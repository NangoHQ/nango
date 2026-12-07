import * as z from 'zod';

const AGENT_SESSION_RESULT_MODEL_PREFIX = '_nango_agent_session_';

/** One model per session, so ending a session deletes everything it stored with one delete by model per connection. */
export function agentSessionResultModel(sessionId: string): string {
    return `${AGENT_SESSION_RESULT_MODEL_PREFIX}${sessionId}`;
}

export function isAgentSessionResultModel(model: string): boolean {
    return model.startsWith(AGENT_SESSION_RESULT_MODEL_PREFIX);
}

/** The data of one stored result record. */
export function agentSessionResultRecord({ recordId, toolName, data }: { recordId: string; toolName: string; data: unknown }) {
    return { id: recordId, tool: toolName, storedAt: new Date().toISOString(), data: data ?? null };
}

const STORED_RESULT_KEY = '_nango_agent_session_stored_result';

export interface StoredAgentSessionResult {
    recordId: string;
    bytes: number;
    shape: string;
    sample: unknown;
}

const storedAgentSessionResultSchema = z
    .object({
        [STORED_RESULT_KEY]: z.object({ recordId: z.string(), bytes: z.number().int().nonnegative(), shape: z.string(), sample: z.unknown() }).strict()
    })
    .strict();

/** What a runner returns as the output of a tool it stored a result for, in place of the result. */
export function storedAgentSessionResultOutput(stored: StoredAgentSessionResult): Record<string, StoredAgentSessionResult> {
    return { [STORED_RESULT_KEY]: stored };
}

/** Null unless the output is the summary of the record the runner was asked to store, so an action result of the same shape is never taken for one. */
export function parseStoredAgentSessionResultOutput(output: unknown, recordId: string): StoredAgentSessionResult | null {
    const parsed = storedAgentSessionResultSchema.safeParse(output);
    if (!parsed.success) {
        return null;
    }
    const stored = parsed.data[STORED_RESULT_KEY] as StoredAgentSessionResult;
    return stored.recordId === recordId ? stored : null;
}
