import { beforeAll, describe, expect, it } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';
import { NangoError, seeders } from '@nangohq/shared';
import { webhookDeliveriesService } from '@nangohq/webhooks';

import { handleValidateConnectionFailure } from './validate-connection.js';

import type { LogContext } from '@nangohq/logs';
import type { Config } from '@nangohq/shared';
import type { DBConnection, DBWebhookDelivery, Provider } from '@nangohq/types';

describe('handleValidateConnectionFailure', () => {
    beforeAll(async () => {
        await multipleMigrations();
    });

    it('deletes a new connection with its pending webhook', async () => {
        const { account, env } = await seeders.seedAccountEnvAndUser();
        const config = await seeders.createConfigSeed(env, 'github', 'github');
        const connection = await seeders.createConnectionSeed({ env, provider: 'github' });
        const other = await seeders.createConnectionSeed({ env, provider: 'github' });
        for (const { id, connection_id } of [connection, other]) {
            (
                await webhookDeliveriesService.create(db.knex, {
                    eventType: 'connection.created',
                    accountId: account.id,
                    environmentId: env.id,
                    targets: ['primary'],
                    payload: {},
                    eventContext: { connection: { id, name: connection_id } },
                    state: 'pending'
                })
            ).unwrap();
        }

        await handleValidateConnectionFailure({
            operation: 'creation',
            connection,
            config: config as Config,
            account,
            environment: env,
            provider: {} as Provider,
            error: new NangoError('connection_validation_failed'),
            logCtx: {} as LogContext
        });

        expect(await db.knex.from<DBConnection>('_nango_connections').where({ id: connection.id })).toStrictEqual([]);
        const rows = await db.knex.from<DBWebhookDelivery>('webhook_deliveries').where({ environment_id: env.id });
        expect(rows.map((row) => row.event_context?.connection.id)).toStrictEqual([other.id]);
    });
});
