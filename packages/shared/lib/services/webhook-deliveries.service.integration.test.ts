import { randomUUID } from 'node:crypto';

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';

import { createEnvironmentSeed } from '../seeders/environment.seeder.js';
import { seedAccountEnvAndUser } from '../seeders/global.seeder.js';
import * as store from './webhook-deliveries.service.js';

import type { DBEnvironment, DBTeam, DBWebhookDelivery } from '@nangohq/types';

const MINUTE_MS = 60_000;

describe('webhook deliveries service', () => {
    let account: DBTeam;
    let env: DBEnvironment;

    beforeAll(async () => {
        await multipleMigrations();
        ({ account, env } = await seedAccountEnvAndUser());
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
        return await createEnvironmentSeed(account.id, randomUUID());
    }

    describe('create', () => {
        it('writes one row per target, with the same event id, due now and expiring 24 hours later', async () => {
            const payload = { type: 'auth', operation: 'deletion' };
            const eventMetadata = { connection: { id: 1, name: 'conn' }, integration: { id: 2, name: 'github', provider: 'github' } };

            (
                await store.create(db.knex, {
                    eventType: 'connection.deleted',
                    accountId: account.id,
                    environmentId: env.id,
                    targets: ['primary', 'https://example.com/hook'],
                    payload,
                    eventMetadata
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
                    event_metadata: eventMetadata,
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
                    eventMetadata: { connection: { id: 1, name: 'conn' } }
                })
            ).unwrap();

            const claimed = (await store.claim(db.knex, { remainingByEnv: new Map(), envMaxConcurrency: 10, limit: 10 })).unwrap();
            expect(claimed).toHaveLength(1);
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

        it('claims a pending_validation row only once it is due', async () => {
            const held = await insert({ state: 'pending_validation', next_attempt_at: new Date(Date.now() + MINUTE_MS) });
            const heldTooLong = await insert({ state: 'pending_validation', next_attempt_at: new Date(Date.now() - 1000) });

            const claimed = await claim();

            expect(claimed.map((row) => row.id)).toStrictEqual([heldTooLong.id]);
            expect((await get(held.id))?.state).toBe('pending_validation');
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
            expect(stats.oldestDueSeconds).toBeGreaterThanOrEqual(300);
            expect(stats.oldestDueSeconds).toBeLessThan(330);
        });

        it('gives 0 for the oldest due row when no row is due', async () => {
            await insert({ next_attempt_at: new Date(Date.now() + MINUTE_MS) });

            expect((await store.getQueueStats(db.knex)).unwrap()).toStrictEqual({ total: 1, oldestDueSeconds: 0 });
        });
    });
});
