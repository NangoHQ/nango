import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { externalWebhookService, seeders } from '@nangohq/shared';

import { authenticateUser, runServer } from '../../../../utils/tests.js';

import type { DBWebhookDelivery } from '@nangohq/types';

const route = '/api/v1/connections/:connectionId';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`DELETE ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    async function deleteSeededConnection() {
        const { env, user } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');
        const connection = await seeders.createConnectionSeed({ env, provider: 'github' });
        (
            await externalWebhookService.upsert(db.knex, {
                environment_id: env.id,
                data: { primary_url: 'https://webhook.invalid/primary', on_connection_deletion: true }
            })
        ).unwrap();
        const session = await authenticateUser(api, user);

        const res = await api.fetch(route, {
            method: 'DELETE',
            query: { env: env.name, provider_config_key: 'github' },
            params: { connectionId: connection.connection_id },
            session
        });

        expect(res.res.status).toBe(200);
        return await db.knex.from<DBWebhookDelivery>('webhook_deliveries').where({ environment_id: env.id });
    }

    it('writes the delivery with the deletion when at-least-once webhooks are on', async () => {
        vi.spyOn(getFlags(), 'isAtLeastOnceWebhooksEnabled').mockResolvedValue(true);

        const rows = await deleteSeededConnection();

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ event_type: 'connection.deleted', target: 'primary', state: 'waiting' });
    });

    it('writes no delivery when at-least-once webhooks are off', async () => {
        expect(await deleteSeededConnection()).toStrictEqual([]);
    });
});
