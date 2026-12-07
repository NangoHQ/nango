import { Err, Ok } from '@nangohq/utils';

import type { Result } from '@nangohq/utils';
import type { Knex } from 'knex';

const AGENT_SESSION_RESULT_MODEL_PREFIX = '_nango_agent_session_';

/** One model per session, so ending a session deletes everything it stored with one delete by model per connection. */
export function agentSessionResultModel(sessionId: string): string {
    return `${AGENT_SESSION_RESULT_MODEL_PREFIX}${sessionId}`;
}

export function isAgentSessionResultModel(model: string): boolean {
    return model.startsWith(AGENT_SESSION_RESULT_MODEL_PREFIX);
}

/** Pass the primary: the write-then-check misses an `ended_at` a lagging replica has not seen. */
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

export function agentSessionResultRecord({ recordId, toolName, data }: { recordId: string; toolName: string; data: unknown }) {
    return { id: recordId, tool: toolName, storedAt: new Date().toISOString(), data: data ?? null };
}
