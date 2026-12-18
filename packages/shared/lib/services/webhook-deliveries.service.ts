import { randomUUID } from 'node:crypto';

import { Err, Ok } from '@nangohq/utils';

import type { DBWebhookDelivery, WebhookDeliveryEventMetadata, WebhookDeliveryEventType } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { Knex } from 'knex';

const TABLE = 'webhook_deliveries';

/**
 * Queues one event for delivery, to be retried for 24 hours.
 * It writes one row per URL the event goes to. Each row is sent and retried on its own.
 * A `waiting` event is sent now. A `pending` one is sent once `releasePending` is called, or after 10 minutes when it never is.
 */
export async function create(
    trx: Knex,
    {
        eventType,
        accountId,
        environmentId,
        targets,
        payload,
        eventMetadata,
        state
    }: {
        eventType: WebhookDeliveryEventType;
        accountId: number;
        environmentId: number;
        targets: DBWebhookDelivery['target'][];
        payload: DBWebhookDelivery['payload'];
        eventMetadata: WebhookDeliveryEventMetadata;
        state: 'pending' | 'waiting';
    }
): Promise<Result<void>> {
    try {
        const eventUuid = randomUUID();
        await trx.from<DBWebhookDelivery>(TABLE).insert(
            targets.map((target) => ({
                event_uuid: eventUuid,
                event_type: eventType,
                account_id: accountId,
                environment_id: environmentId,
                target,
                payload,
                event_metadata: eventMetadata,
                state,
                next_attempt_at: state === 'pending' ? trx.raw(`now() + interval '10 minutes'`) : trx.fn.now(),
                expires_at: trx.raw(`now() + interval '24 hours'`)
            }))
        );
        return Ok(undefined);
    } catch (err) {
        return Err(new Error('failed_to_create_webhook_deliveries', { cause: err }));
    }
}

/**
 * The claim counts the attempt and sets the time of the next retry, as if the attempt had already failed,
 * so a caller that dies after the claim leaves the row ready for that retry.
 */
export async function claim(
    db: Knex,
    { remainingByEnv, envMaxConcurrency, limit }: { remainingByEnv: Map<number, number>; envMaxConcurrency: number; limit: number }
): Promise<Result<DBWebhookDelivery[]>> {
    try {
        const res = await db.raw<{ rows: DBWebhookDelivery[] }>(
            `WITH in_flight AS (
                -- 1. The environments the caller is already sending for, with how many more rows each can take
                SELECT * FROM unnest(CAST(:environmentIds AS int[]), CAST(:remaining AS int[])) AS t(environment_id, remaining)
            ), envs AS (
                -- 2. The environments with due rows that can take more, the one with the oldest due row first.
                --    An environment the caller is not sending for can take the full cap
                SELECT d.environment_id, COALESCE(f.remaining, :envMaxConcurrency) AS remaining
                FROM ${TABLE} d
                LEFT JOIN in_flight f ON f.environment_id = d.environment_id
                WHERE d.next_attempt_at <= now()
                  AND COALESCE(f.remaining, :envMaxConcurrency) > 0
                GROUP BY d.environment_id, f.remaining
                ORDER BY min(d.next_attempt_at)
            ), picked AS (
                -- 3. For each of them its oldest due rows, as many as it can take, skipping the rows another pod is claiming
                SELECT d.id
                FROM envs e
                CROSS JOIN LATERAL (
                    SELECT id
                    FROM ${TABLE}
                    WHERE environment_id = e.environment_id AND next_attempt_at <= now()
                    ORDER BY next_attempt_at
                    LIMIT e.remaining
                    FOR UPDATE SKIP LOCKED
                ) d
                LIMIT :limit
            )
            -- 4. Count the attempt and set the next retry. The delay doubles from 1 minute up to 1 hour, plus up to 10% of jitter
            UPDATE ${TABLE} w
            SET state = 'sending',
                attempts = w.attempts + 1,
                next_attempt_at = now() + LEAST(interval '1 minute' * power(2, w.attempts), interval '1 hour') * (1 + random() * 0.1),
                updated_at = now()
            FROM picked
            WHERE w.id = picked.id
            RETURNING w.*`,
            { environmentIds: [...remainingByEnv.keys()], remaining: [...remainingByEnv.values()], envMaxConcurrency, limit }
        );
        return Ok(res.rows);
    } catch (err) {
        return Err(new Error('failed_to_claim_webhook_deliveries', { cause: err }));
    }
}

function pendingOfConnection(db: Knex, { environmentId, connectionId }: { environmentId: number; connectionId: number }) {
    return db
        .from<DBWebhookDelivery>(TABLE)
        .where({ environment_id: environmentId, state: 'pending' })
        .whereRaw(`(event_metadata->'connection'->>'id')::int = ?`, [connectionId]);
}

/** Makes the pending deliveries of a connection due now. */
export async function releasePending(db: Knex, props: { environmentId: number; connectionId: number }): Promise<Result<void>> {
    try {
        await pendingOfConnection(db, props).update({ state: 'waiting', next_attempt_at: db.fn.now(), updated_at: db.fn.now() });
        return Ok(undefined);
    } catch (err) {
        return Err(new Error('failed_to_release_pending_webhook_deliveries', { cause: err }));
    }
}

export async function removePending(db: Knex, props: { environmentId: number; connectionId: number }): Promise<Result<void>> {
    try {
        await pendingOfConnection(db, props).delete();
        return Ok(undefined);
    } catch (err) {
        return Err(new Error('failed_to_delete_pending_webhook_deliveries', { cause: err }));
    }
}

export async function remove(db: Knex, { id }: Pick<DBWebhookDelivery, 'id'>): Promise<Result<void>> {
    try {
        await db.from<DBWebhookDelivery>(TABLE).where({ id }).delete();
        return Ok(undefined);
    } catch (err) {
        return Err(new Error('failed_to_delete_webhook_delivery', { cause: err }));
    }
}

/**
 * The next retry of the row was set by the claim.
 * Does nothing when the row was claimed again since, which `attempts` tells.
 */
export async function release(
    db: Knex,
    { id, attempts, lastStatusCode }: Pick<DBWebhookDelivery, 'id' | 'attempts'> & { lastStatusCode: number | null }
): Promise<Result<void>> {
    try {
        await db
            .from<DBWebhookDelivery>(TABLE)
            .where({ id, attempts, state: 'sending' })
            .update({ state: 'waiting', last_status_code: lastStatusCode, updated_at: db.fn.now() });
        return Ok(undefined);
    } catch (err) {
        return Err(new Error('failed_to_release_webhook_delivery', { cause: err }));
    }
}

/** `oldestDueSeconds` is 0 when no row is due. */
export async function getQueueStats(db: Knex): Promise<Result<{ total: number; oldestDueSeconds: number }>> {
    try {
        const res = await db.raw<{ rows: { total: number; oldest_due_seconds: number | null }[] }>(
            `SELECT count(*)::int AS total,
                    EXTRACT(EPOCH FROM now() - min(next_attempt_at) FILTER (WHERE next_attempt_at <= now()))::float AS oldest_due_seconds
             FROM ${TABLE}`
        );
        return Ok({ total: res.rows[0]?.total ?? 0, oldestDueSeconds: res.rows[0]?.oldest_due_seconds ?? 0 });
    } catch (err) {
        return Err(new Error('failed_to_get_webhook_deliveries_queue_stats', { cause: err }));
    }
}

/** Null when the environment is deleted. */
export async function getEnvironment(db: Knex, { environmentId }: { environmentId: number }): Promise<Result<{ name: string; accountName: string } | null>> {
    try {
        const row = await db
            .from('_nango_environments as e')
            .join('_nango_accounts as a', 'a.id', 'e.account_id')
            .where({ 'e.id': environmentId, 'e.deleted': false })
            .select<{ name: string; accountName: string }>('e.name', 'a.name as accountName')
            .first();
        return Ok(row ?? null);
    } catch (err) {
        return Err(new Error('failed_to_get_webhook_delivery_environment', { cause: err }));
    }
}
