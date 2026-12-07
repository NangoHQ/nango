import * as z from 'zod';

import { Err, Ok } from '@nangohq/utils';

import type { Result } from '@nangohq/utils';
import type { Knex } from 'knex';
import type { JsonValue } from 'type-fest';

const AGENT_SESSION_RESULT_MODEL_PREFIX = '_nango_agent_session_';

/** One model per session, so ending a session deletes everything it stored with one delete by model per connection. */
export function agentSessionResultModel(sessionId: string): string {
    return `${AGENT_SESSION_RESULT_MODEL_PREFIX}${sessionId}`;
}

export function isAgentSessionResultModel(model: string): boolean {
    return model.startsWith(AGENT_SESSION_RESULT_MODEL_PREFIX);
}

export async function isAgentSessionEnded(knex: Knex, { sessionId, environmentId }: { sessionId: string; environmentId: number }): Promise<Result<boolean>> {
    try {
        const session = await knex
            .from('agent_sessions')
            .select<{ ended_at: Date | null }[]>('ended_at')
            .where({ id: sessionId, environment_id: environmentId })
            .first();
        return Ok(!session || session.ended_at !== null);
    } catch (err) {
        return Err(new Error('failed_to_check_agent_session_ended', { cause: err }));
    }
}

export function agentSessionResultRecord({ recordId, toolName, data }: { recordId: string; toolName: string; data: JsonValue | undefined }) {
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

export function storedAgentSessionResultOutput(stored: StoredAgentSessionResult): Record<string, StoredAgentSessionResult> {
    return { [STORED_RESULT_KEY]: stored };
}

/** Matches the record id too, so a tool output that happens to have this shape is never taken for a stored summary. */
export function parseStoredAgentSessionResultOutput(output: unknown, recordId: string): StoredAgentSessionResult | null {
    const parsed = storedAgentSessionResultSchema.safeParse(output);
    if (!parsed.success) {
        return null;
    }
    const stored = parsed.data[STORED_RESULT_KEY] as StoredAgentSessionResult;
    return stored.recordId === recordId ? stored : null;
}
