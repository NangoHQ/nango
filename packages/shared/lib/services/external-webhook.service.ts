import { pick } from 'lodash-es';

import db from '@nangohq/database';
import { Err, Ok } from '@nangohq/utils';

import type { DBExternalWebhook } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { Knex } from 'knex';

const WEBHOOK_FIELDS = [
    'primary_url',
    'secondary_url',
    'on_auth_creation',
    'on_auth_refresh_error',
    'on_sync_completion_always',
    'on_sync_error',
    'on_async_action_completion',
    'on_connection_deletion'
] as const satisfies readonly (keyof DBExternalWebhook)[];

export async function get(id: number, trx: Knex = db.knex): Promise<DBExternalWebhook | null> {
    const result = await trx.select('*').from<DBExternalWebhook>('_nango_external_webhooks').where({ environment_id: id }).first();

    return result || null;
}

export async function upsert(
    trx: Knex,
    {
        environment_id,
        data
    }: {
        trx?: Knex;
        environment_id: number;
        data: Partial<Pick<DBExternalWebhook, (typeof WEBHOOK_FIELDS)[number]>>;
    }
): Promise<Result<DBExternalWebhook>> {
    try {
        const [webhook] = await trx
            .from<DBExternalWebhook>('_nango_external_webhooks')
            .insert({
                environment_id,
                ...pick(data, WEBHOOK_FIELDS)
            })
            .onConflict('environment_id')
            .merge()
            .returning('*');

        if (!webhook) {
            return Err(new Error('failed_to_upsert_external_webhook'));
        }
        return Ok(webhook);
    } catch (err) {
        return Err(err);
    }
}
