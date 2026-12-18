import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';
import { logContextGetter } from '@nangohq/logs';
import { seeders } from '@nangohq/shared';

import { envs } from '../../env.js';
import { WebhookDeliveryWorker } from './worker.js';

import type { DBEnvironment, DBTeam, DBWebhookDelivery } from '@nangohq/types';
import type { deliverOnce } from '@nangohq/webhooks';

const MINUTE_MS = 60_000;

describe('webhook deliveries', () => {
    const logsEnabled = envs.NANGO_LOGS_ENABLED;
    let account: DBTeam;
    let env: DBEnvironment;

    beforeAll(async () => {
        await multipleMigrations();
        envs.NANGO_LOGS_ENABLED = false;
        ({ account, env } = await seeders.seedAccountEnvAndUser());
        await db.knex.from('_nango_external_webhooks').where({ environment_id: env.id }).update({ primary_url: 'https://example.com/primary' });
    });

    afterAll(() => {
        envs.NANGO_LOGS_ENABLED = logsEnabled;
    });

    beforeEach(async () => {
        await db.knex.from('webhook_deliveries').delete();
    });

    async function insert(overrides: Partial<Omit<DBWebhookDelivery, 'id'>> = {}): Promise<DBWebhookDelivery> {
        const [row] = await db.knex
            .from<DBWebhookDelivery>('webhook_deliveries')
            .insert({
                event_uuid: randomUUID(),
                event_type: 'connection.created',
                account_id: account.id,
                environment_id: env.id,
                target: 'primary',
                payload: { type: 'auth', operation: 'creation' },
                state: 'waiting',
                next_attempt_at: new Date(Date.now() - 1000),
                expires_at: new Date(Date.now() + 24 * 60 * MINUTE_MS),
                ...overrides
            })
            .returning('*');
        return row!;
    }

    async function get(id: string): Promise<DBWebhookDelivery | undefined> {
        return await db.knex.from<DBWebhookDelivery>('webhook_deliveries').where({ id }).first();
    }

    async function otherEnvironment(): Promise<DBEnvironment> {
        return await seeders.createEnvironmentSeed(account.id, randomUUID());
    }

    describe('worker', () => {
        const delivered = { success: true, statusCode: 200 } as const;
        const rejected = { success: false, statusCode: 500, retry: true } as const;

        function createWorker(send: typeof deliverOnce, opts: { maxConcurrency?: number; envMaxConcurrency?: number } = {}) {
            return new WebhookDeliveryWorker({ maxConcurrency: 100, envMaxConcurrency: 10, claimIntervalMs: 1000, send, ...opts });
        }

        // stop() waits for the deliveries the claim started.
        async function claimAndWait(worker: WebhookDeliveryWorker): Promise<void> {
            await worker.claim();
            await worker.stop();
        }

        it('sends the payload to the URL of the environment and deletes the row', async () => {
            const send = vi.fn<typeof deliverOnce>().mockResolvedValue(delivered);
            const row = await insert();

            await claimAndWait(createWorker(send));

            expect(send).toHaveBeenCalledTimes(1);
            expect(send.mock.calls[0]![0]).toMatchObject({
                url: 'https://example.com/primary',
                eventUuid: row.event_uuid,
                body: { type: 'auth', operation: 'creation' },
                webhookType: 'auth'
            });
            expect(send.mock.calls[0]![0].secret).toBeTruthy();
            expect(await get(row.id)).toBeUndefined();
        });

        it('sets the connection and the integration of the event on the log operation', async () => {
            const createLogCtx = vi.spyOn(logContextGetter, 'create');
            const eventMetadata = { connection: { id: 12, name: 'conn-1' }, integration: { id: 34, name: 'github-prod', provider: 'github' } };
            const row = await insert({ event_metadata: eventMetadata });

            await claimAndWait(createWorker(vi.fn<typeof deliverOnce>().mockResolvedValue(delivered)));

            expect(createLogCtx).toHaveBeenCalledWith(
                { operation: { type: 'webhook', action: 'connection_create' } },
                {
                    account: { id: account.id, name: account.name },
                    environment: { id: env.id, name: env.name },
                    ...eventMetadata,
                    meta: { webhookId: `ngo_${row.event_uuid}`, attempt: 1 }
                }
            );
            createLogCtx.mockRestore();
        });

        it('sends to the URL stored on the row when it is not primary or secondary', async () => {
            const send = vi.fn<typeof deliverOnce>().mockResolvedValue(delivered);
            await insert({ target: 'https://example.com/override' });

            await claimAndWait(createWorker(send));

            expect(send.mock.calls[0]![0].url).toBe('https://example.com/override');
        });

        it('puts the row back in the queue with the status code when the attempt fails', async () => {
            const send = vi.fn<typeof deliverOnce>().mockResolvedValue(rejected);
            const row = await insert();

            await claimAndWait(createWorker(send));

            const after = await get(row.id);
            expect(after).toMatchObject({ state: 'waiting', attempts: 1, last_status_code: 500 });
            expect(after!.next_attempt_at.getTime()).toBeGreaterThan(Date.now());
        });

        it('fails the attempt without sending when the environment has no such URL', async () => {
            const send = vi.fn<typeof deliverOnce>().mockResolvedValue(delivered);
            const row = await insert({ target: 'secondary' });

            await claimAndWait(createWorker(send));

            expect(send).not.toHaveBeenCalled();
            expect(await get(row.id)).toMatchObject({ state: 'waiting', attempts: 1, last_status_code: null });
        });

        it('puts the row back in the queue when sending throws', async () => {
            const send = vi.fn<typeof deliverOnce>().mockRejectedValue(new Error('boom'));
            const row = await insert();

            await claimAndWait(createWorker(send));

            expect(await get(row.id)).toMatchObject({ state: 'waiting', attempts: 1, last_status_code: null });
        });

        it('deletes the row when the attempt fails in a way that a retry cannot fix', async () => {
            const send = vi.fn<typeof deliverOnce>().mockResolvedValue({ success: false, statusCode: null, retry: false });
            const row = await insert();

            await claimAndWait(createWorker(send));

            expect(send).toHaveBeenCalledTimes(1);
            expect(await get(row.id)).toBeUndefined();
        });

        it('deletes the row when the attempt fails and the next retry falls after expires_at', async () => {
            const send = vi.fn<typeof deliverOnce>().mockResolvedValue(rejected);
            const row = await insert({ expires_at: new Date(Date.now() + MINUTE_MS / 2) });

            await claimAndWait(createWorker(send));

            expect(send).toHaveBeenCalledTimes(1);
            expect(await get(row.id)).toBeUndefined();
        });

        it('deletes a row claimed after its expires_at without sending it', async () => {
            const send = vi.fn<typeof deliverOnce>().mockResolvedValue(delivered);
            const row = await insert({ state: 'sending', attempts: 3, expires_at: new Date(Date.now() - 1000) });

            await claimAndWait(createWorker(send));

            expect(send).not.toHaveBeenCalled();
            expect(await get(row.id)).toBeUndefined();
        });

        it('deletes the row of a deleted environment without sending it', async () => {
            const send = vi.fn<typeof deliverOnce>().mockResolvedValue(delivered);
            const deletedEnv = await otherEnvironment();
            await db.knex.from('_nango_environments').where({ id: deletedEnv.id }).update({ deleted: true, deleted_at: new Date() });
            const row = await insert({ environment_id: deletedEnv.id });

            await claimAndWait(createWorker(send));

            expect(send).not.toHaveBeenCalled();
            expect(await get(row.id)).toBeUndefined();
        });

        it('keeps the requests in flight for an environment under its cap across claims', async () => {
            const pending: (() => void)[] = [];
            const send = vi.fn<typeof deliverOnce>().mockImplementation(() => new Promise((resolve) => pending.push(() => resolve(delivered))));
            const other = await otherEnvironment();
            await db.knex.from('_nango_external_webhooks').where({ environment_id: other.id }).update({ primary_url: 'https://example.com/other' });
            for (let i = 0; i < 4; i++) {
                await insert();
                await insert({ environment_id: other.id });
            }
            const worker = createWorker(send, { envMaxConcurrency: 3 });

            await worker.claim();
            await worker.claim();
            await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(6));

            const sending = await db.knex.from<DBWebhookDelivery>('webhook_deliveries').where({ state: 'sending' });
            expect(sending.filter((row) => row.environment_id === env.id)).toHaveLength(3);
            expect(sending.filter((row) => row.environment_id === other.id)).toHaveLength(3);

            pending.forEach((resolve) => resolve());
            await worker.stop();
        });

        it('keeps the requests in flight under the number of slots across claims', async () => {
            const pending: (() => void)[] = [];
            const send = vi.fn<typeof deliverOnce>().mockImplementation(() => new Promise((resolve) => pending.push(() => resolve(delivered))));
            for (let i = 0; i < 4; i++) {
                await insert();
            }
            const worker = createWorker(send, { maxConcurrency: 2 });

            await worker.claim();
            await worker.claim();
            await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));

            expect(await db.knex.from<DBWebhookDelivery>('webhook_deliveries').where({ state: 'sending' })).toHaveLength(2);

            pending.forEach((resolve) => resolve());
            await worker.stop();
        });

        it('waits for the requests in flight when it stops', async () => {
            let respond!: () => void;
            const send = vi.fn<typeof deliverOnce>().mockImplementation(() => new Promise((resolve) => (respond = () => resolve(delivered))));
            const row = await insert();
            const worker = createWorker(send);

            await worker.claim();
            await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
            let stopped = false;
            const stopping = worker.stop().then(() => (stopped = true));
            await new Promise((resolve) => setTimeout(resolve, 50));
            expect(stopped).toBe(false);

            respond();
            await stopping;

            expect(await get(row.id)).toBeUndefined();
        });
    });
});
