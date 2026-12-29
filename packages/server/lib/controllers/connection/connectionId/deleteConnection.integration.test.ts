import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { connectionService, externalWebhookService, seeders } from '@nangohq/shared';
import { Err } from '@nangohq/utils';
import { webhookDeliveriesService } from '@nangohq/webhooks';

import { runServer, shouldBeProtected } from '../../../utils/tests.js';

import type { DBConnection, DBEnvironment, DBExternalWebhook, DBTeam, DBWebhookDelivery, IntegrationConfig } from '@nangohq/types';

let api: Awaited<ReturnType<typeof runServer>>;

const endpoint = '/connection/:connectionId';

describe(`DELETE ${endpoint}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    async function seed({ settings, webhookUrlOverride }: { settings?: Partial<DBExternalWebhook>; webhookUrlOverride?: string } = {}): Promise<{
        account: DBTeam;
        env: DBEnvironment;
        secret: string;
        integration: IntegrationConfig;
        connection: DBConnection;
    }> {
        const { account, env, apiKey } = await seeders.seedAccountEnvAndUser();
        const integration = await seeders.createConfigSeed(env, 'github', 'github');
        const connection = await seeders.createConnectionSeed({
            env,
            provider: 'github',
            tags: { team: 'a' },
            ...(webhookUrlOverride && { webhook_url_override: webhookUrlOverride })
        });
        if (settings) {
            (await externalWebhookService.upsert(db.knex, { environment_id: env.id, data: settings })).unwrap();
        }
        return { account, env, secret: apiKey.secret, integration, connection };
    }

    async function deleteConnection({ secret, connection }: { secret: string; connection: DBConnection }) {
        return await api.fetch(endpoint, {
            method: 'DELETE',
            token: secret,
            params: { connectionId: connection.connection_id },
            query: { provider_config_key: 'github' }
        });
    }

    async function getDeliveries(env: DBEnvironment): Promise<DBWebhookDelivery[]> {
        return await db.knex.from<DBWebhookDelivery>('webhook_deliveries').where({ environment_id: env.id }).orderBy('id');
    }

    async function isDeleted(connection: DBConnection): Promise<boolean> {
        const row = await db.knex.from<DBConnection>('_nango_connections').where({ id: connection.id }).first();
        return row!.deleted;
    }

    it('should be protected', async () => {
        const res = await api.fetch(endpoint, { method: 'DELETE', params: { connectionId: 'test' }, query: { provider_config_key: 'github' } });

        shouldBeProtected(res);
    });

    describe('with at-least-once webhooks', () => {
        const allOn = { primary_url: 'https://webhook.invalid/primary', secondary_url: 'https://webhook.invalid/secondary', on_connection_deletion: true };

        function enableFlag() {
            return vi.spyOn(getFlags(), 'isAtLeastOnceWebhooksEnabled').mockResolvedValue(true);
        }

        it('writes one delivery per URL of the environment with the deletion', async () => {
            const flag = enableFlag();
            const { account, env, secret, integration, connection } = await seed({ settings: allOn });

            const res = await deleteConnection({ secret, connection });

            expect(res.res.status).toBe(200);
            expect(flag).toHaveBeenCalledWith(account.uuid);
            const deleted = await db.knex.from<DBConnection>('_nango_connections').where({ id: connection.id }).first();
            expect(deleted!.deleted).toBe(true);

            const rows = await getDeliveries(env);
            expect(rows.map((row) => row.target)).toStrictEqual(['primary', 'secondary']);
            expect(rows[0]!.event_uuid).toBe(rows[1]!.event_uuid);
            for (const row of rows) {
                expect(row).toMatchObject({
                    event_type: 'connection.deleted',
                    account_id: account.id,
                    environment_id: env.id,
                    state: 'waiting',
                    event_context: {
                        connection: { id: connection.id, name: connection.connection_id },
                        integration: { id: integration.id, name: 'github', provider: 'github' }
                    }
                });
                expect(row.payload).toStrictEqual({
                    from: 'nango',
                    type: 'auth',
                    connectionId: connection.connection_id,
                    providerConfigKey: 'github',
                    authMode: 'OAUTH2',
                    provider: 'github',
                    environment: env.name,
                    operation: 'deletion',
                    tags: { team: 'a' },
                    success: true,
                    occurredAt: deleted!.deleted_at!.toISOString()
                });
            }
        });

        it('writes one delivery to the webhook URL of the connection when it has one', async () => {
            enableFlag();
            const { env, secret, connection } = await seed({ settings: allOn, webhookUrlOverride: 'https://webhook.invalid/override' });

            await deleteConnection({ secret, connection });

            const rows = await getDeliveries(env);
            expect(rows.map((row) => row.target)).toStrictEqual(['https://webhook.invalid/override']);
        });

        it('writes no delivery when the environment does not send deletion webhooks', async () => {
            enableFlag();
            const { env, secret, connection } = await seed({ settings: { ...allOn, on_connection_deletion: false } });

            await deleteConnection({ secret, connection });

            expect(await isDeleted(connection)).toBe(true);
            expect(await getDeliveries(env)).toStrictEqual([]);
        });

        it('writes no delivery when the environment has no URL', async () => {
            enableFlag();
            const { env, secret, connection } = await seed({ settings: { on_connection_deletion: true } });

            await deleteConnection({ secret, connection });

            expect(await isDeleted(connection)).toBe(true);
            expect(await getDeliveries(env)).toStrictEqual([]);
        });

        it('does not delete the connection when the delivery cannot be written', async () => {
            enableFlag();
            vi.spyOn(webhookDeliveriesService, 'create').mockResolvedValue(Err(new Error('failed_to_create_webhook_deliveries')));
            const deleteFunctions = vi.spyOn(connectionService, 'deleteFunctionsOfConnection');
            const { env, secret, connection } = await seed({ settings: allOn });

            const res = await deleteConnection({ secret, connection });

            expect(res.res.status).toBe(500);
            expect(await isDeleted(connection)).toBe(false);
            // Their schedules would not come back with the rollback.
            expect(deleteFunctions).not.toHaveBeenCalled();
            expect(await getDeliveries(env)).toStrictEqual([]);
        });
    });

    it('writes no delivery when at-least-once webhooks are off', async () => {
        const { env, secret, connection } = await seed({
            settings: { primary_url: 'https://webhook.invalid/primary', on_connection_deletion: true }
        });

        const res = await deleteConnection({ secret, connection });

        expect(res.res.status).toBe(200);
        expect(await isDeleted(connection)).toBe(true);
        expect(await getDeliveries(env)).toStrictEqual([]);
    });
});
