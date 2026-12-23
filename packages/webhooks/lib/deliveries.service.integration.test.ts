import { randomUUID } from 'node:crypto';

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';
import { seeders } from '@nangohq/shared';

import * as store from './deliveries.service.js';

import type { DBEnvironment, DBTeam, DBWebhookDelivery } from '@nangohq/types';

const MINUTE_MS = 60_000;

describe('webhook deliveries service', () => {
    let account: DBTeam;
    let env: DBEnvironment;

    beforeAll(async () => {
        await multipleMigrations();
        ({ account, env } = await seeders.seedAccountEnvAndUser());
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

    async function createPending({ connectionId, environmentId = env.id }: { connectionId: number; environmentId?: number }) {
        return await store.create(db.knex, {
            eventType: 'connection.created',
            accountId: account.id,
            environmentId,
            targets: ['primary', 'secondary'],
            payload: {},
            eventContext: { connection: { id: connectionId, name: 'conn' } },
            state: 'pending'
        });
    }

    async function otherEnvironment(): Promise<DBEnvironment> {
        return await seeders.createEnvironmentSeed(account.id, randomUUID());
    }

    describe('create', () => {
        it('writes one row per target, with the same event id, due now and expiring 24 hours later', async () => {
            const payload = { type: 'auth', operation: 'deletion' };
            const eventContext = { connection: { id: 1, name: 'conn' }, integration: { id: 2, name: 'github', provider: 'github' } };

            (
                await store.create(db.knex, {
                    eventType: 'connection.deleted',
                    accountId: account.id,
                    environmentId: env.id,
                    targets: ['primary', 'https://example.com/hook'],
                    payload,
                    eventContext,
                    state: 'waiting'
                })
            ).unwrap();

            const rows: DBWebhookDelivery[] = await db.knex.from<DBWebhookDelivery>('webhook_deliveries').orderBy('id');
            expect(rows.map((row) => row.target)).toStrictEqual(['primary', 'https://example.com/hook']);
            expect(rows[0]!.event_uuid).toBe(rows[1]!.event_uuid);
            for (const row of rows) {
                expect(row).toMatchObject({
                    event_type: 'connection.deleted',
                    account_id: account.id,
                    environment_id: env.id,
                    payload,
                    event_context: eventContext,
                    state: 'waiting',
                    attempts: 0,
                    last_status_code: null
                });
                expect(row.next_attempt_at.getTime()).toBe(row.created_at.getTime());
                expect(row.expires_at.getTime() - row.created_at.getTime()).toBe(24 * 60 * MINUTE_MS);
            }
        });

        it('writes rows that the claim returns', async () => {
            (
                await store.create(db.knex, {
                    eventType: 'connection.deleted',
                    accountId: account.id,
                    environmentId: env.id,
                    targets: ['primary'],
                    payload: {},
                    eventContext: { connection: { id: 1, name: 'conn' } },
                    state: 'waiting'
                })
            ).unwrap();

            const claimed = (await store.claim(db.knex, { remainingByEnv: new Map(), envMaxConcurrency: 10, limit: 10 })).unwrap();
            expect(claimed).toHaveLength(1);
        });

        it('writes pending rows that are due 10 minutes later', async () => {
            (await createPending({ connectionId: 1 })).unwrap();

            const rows: DBWebhookDelivery[] = await db.knex.from<DBWebhookDelivery>('webhook_deliveries');
            expect(rows.map((row) => row.state)).toStrictEqual(['pending', 'pending']);
            for (const row of rows) {
                expect(row.next_attempt_at.getTime() - row.created_at.getTime()).toBe(10 * MINUTE_MS);
            }
            expect((await store.claim(db.knex, { remainingByEnv: new Map(), envMaxConcurrency: 10, limit: 10 })).unwrap()).toStrictEqual([]);
        });
    });

    describe('pending rows of a connection', () => {
        it('releasePending makes them due now and leaves the other rows as they are', async () => {
            (await createPending({ connectionId: 1 })).unwrap();
            (await createPending({ connectionId: 2 })).unwrap();
            (await createPending({ connectionId: 1, environmentId: (await otherEnvironment()).id })).unwrap();
            const sending = await insert({ state: 'sending', event_context: { connection: { id: 1, name: 'conn' } } });

            (await store.releasePending(db.knex, { environmentId: env.id, connectionId: 1 })).unwrap();

            const rows: DBWebhookDelivery[] = await db.knex.from<DBWebhookDelivery>('webhook_deliveries').orderBy('id');
            expect(rows.map((row) => row.state)).toStrictEqual(['waiting', 'waiting', 'pending', 'pending', 'pending', 'pending', 'sending']);
            expect((await get(sending.id))?.next_attempt_at).toStrictEqual(sending.next_attempt_at);
            const claimed = (await store.claim(db.knex, { remainingByEnv: new Map(), envMaxConcurrency: 10, limit: 10 })).unwrap();
            expect(claimed.map((row) => row.id).sort()).toStrictEqual([rows[0]!.id, rows[1]!.id, sending.id].sort());
        });

        it('removePending deletes them and leaves the other rows', async () => {
            (await createPending({ connectionId: 1 })).unwrap();
            (await createPending({ connectionId: 2 })).unwrap();
            const waiting = await insert({ state: 'waiting', event_context: { connection: { id: 1, name: 'conn' } } });

            (await store.removePending(db.knex, { environmentId: env.id, connectionId: 1 })).unwrap();

            const rows: DBWebhookDelivery[] = await db.knex.from<DBWebhookDelivery>('webhook_deliveries').orderBy('id');
            expect(rows.map((row) => [row.state, row.event_context?.connection.id])).toStrictEqual([
                ['pending', 2],
                ['pending', 2],
                ['waiting', 1]
            ]);
            expect(rows[2]!.id).toBe(waiting.id);
        });
    });

    describe('claim', () => {
        const claim = async (opts: Partial<Parameters<typeof store.claim>[1]> = {}) =>
            (await store.claim(db.knex, { remainingByEnv: new Map(), envMaxConcurrency: 10, limit: 100, ...opts })).unwrap();

        it('claims the rows that are due and leaves the others', async () => {
            const due = await insert();
            const later = await insert({ next_attempt_at: new Date(Date.now() + MINUTE_MS) });

            const claimed = await claim();

            expect(claimed.map((row) => row.id)).toStrictEqual([due.id]);
            expect((await get(later.id))?.state).toBe('waiting');
        });

        it('claims a pending row only once it is due', async () => {
            const held = await insert({ state: 'pending', next_attempt_at: new Date(Date.now() + MINUTE_MS) });
            const heldTooLong = await insert({ state: 'pending', next_attempt_at: new Date(Date.now() - 1000) });

            const claimed = await claim();

            expect(claimed.map((row) => row.id)).toStrictEqual([heldTooLong.id]);
            expect((await get(held.id))?.state).toBe('pending');
        });

        it('counts the attempt and sets the next retry a minute later', async () => {
            const row = await insert();

            const [claimed] = await claim();

            expect(claimed).toMatchObject({ id: row.id, state: 'sending', attempts: 1 });
            const delayMs = claimed!.next_attempt_at.getTime() - Date.now();
            expect(delayMs).toBeGreaterThan(0.9 * MINUTE_MS);
            expect(delayMs).toBeLessThan(1.2 * MINUTE_MS);
        });

        it('doubles the delay with each attempt, up to an hour', async () => {
            await insert({ attempts: 2 });
            await insert({ attempts: 8, environment_id: (await otherEnvironment()).id });

            const claimed = await claim();

            const delayMinutes = (attempts: number) => (claimed.find((row) => row.attempts === attempts)!.next_attempt_at.getTime() - Date.now()) / MINUTE_MS;
            expect(delayMinutes(3)).toBeGreaterThan(3.9);
            expect(delayMinutes(3)).toBeLessThan(4.5);
            expect(delayMinutes(9)).toBeGreaterThan(59);
            expect(delayMinutes(9)).toBeLessThan(67);
        });

        it('claims a row left in sending once its retry is due', async () => {
            const row = await insert({ state: 'sending', attempts: 1 });

            const claimed = await claim();

            expect(claimed).toMatchObject([{ id: row.id, attempts: 2 }]);
        });

        it('takes at most the cap per environment and the limit in total', async () => {
            const other = await otherEnvironment();
            for (let i = 0; i < 5; i++) {
                await insert();
                await insert({ environment_id: other.id });
            }

            const capped = await claim({ envMaxConcurrency: 2 });
            expect(capped.filter((row) => row.environment_id === env.id)).toHaveLength(2);
            expect(capped.filter((row) => row.environment_id === other.id)).toHaveLength(2);

            const limited = await claim({ limit: 3 });
            expect(limited).toHaveLength(3);
        });

        it('takes rows from every environment in turn when the limit is under what they could take', async () => {
            const other = await otherEnvironment();
            const third = await otherEnvironment();
            // The rows of env are the oldest, so without taking turns they would fill the claim.
            for (let i = 0; i < 4; i++) {
                await insert({ next_attempt_at: new Date(Date.now() - 10 * MINUTE_MS) });
                await insert({ environment_id: other.id });
                await insert({ environment_id: third.id });
            }

            const claimed = await claim({ limit: 6 });

            expect(claimed).toHaveLength(6);
            for (const environment of [env, other, third]) {
                expect(claimed.filter((row) => row.environment_id === environment.id)).toHaveLength(2);
            }
        });

        it('returns how long the row was due', async () => {
            await insert({ next_attempt_at: new Date(Date.now() - 5 * MINUTE_MS) });

            const [claimed] = await claim();

            expect(claimed!.lag_ms).toBeGreaterThan(5 * MINUTE_MS - 1000);
            expect(claimed!.lag_ms).toBeLessThan(6 * MINUTE_MS);
        });

        it('returns the names of the environment and of the account', async () => {
            await insert();

            const [claimed] = await claim();

            expect(claimed).toMatchObject({ environment_id: env.id, environment_name: env.name, account_name: account.name });
        });

        it('claims the row of a deleted environment, without names', async () => {
            const deleted = await otherEnvironment();
            await db.knex.from('_nango_environments').where({ id: deleted.id }).update({ deleted: true, deleted_at: new Date() });
            await insert({ environment_id: deleted.id });

            const [claimed] = await claim();

            expect(claimed).toMatchObject({ environment_id: deleted.id, environment_name: null, account_name: null });
        });

        it('takes what an environment in flight can still take, and nothing when it is at its cap', async () => {
            const other = await otherEnvironment();
            for (let i = 0; i < 3; i++) {
                await insert();
                await insert({ environment_id: other.id });
            }

            const claimed = await claim({
                remainingByEnv: new Map([
                    [env.id, 0],
                    [other.id, 1]
                ])
            });

            expect(claimed.map((row) => row.environment_id)).toStrictEqual([other.id]);
        });
    });

    describe('release', () => {
        it('does not touch a row that was claimed again', async () => {
            const row = await insert({ state: 'sending', attempts: 2 });

            (await store.release(db.knex, { id: row.id, attempts: 1, lastStatusCode: 500 })).unwrap();

            expect(await get(row.id)).toMatchObject({ state: 'sending', last_status_code: null });
        });
    });

    describe('getQueueStats', () => {
        it('counts every row and gives the age of the oldest due one', async () => {
            await insert({ next_attempt_at: new Date(Date.now() - 5 * MINUTE_MS) });
            await insert({ next_attempt_at: new Date(Date.now() - 1000) });
            await insert({ next_attempt_at: new Date(Date.now() + MINUTE_MS) });

            const stats = (await store.getQueueStats(db.knex)).unwrap();

            expect(stats.total).toBe(3);
            expect(stats.oldestDueSeconds).toBeGreaterThan(299);
            expect(stats.oldestDueSeconds).toBeLessThan(330);
        });

        it('gives 0 for the oldest due row when no row is due', async () => {
            await insert({ next_attempt_at: new Date(Date.now() + MINUTE_MS) });

            expect((await store.getQueueStats(db.knex)).unwrap()).toStrictEqual({ total: 1, oldestDueSeconds: 0 });
        });
    });
});
