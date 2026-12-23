import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';
import { pubsub, seeders, updatePlan } from '@nangohq/shared';
import { Ok } from '@nangohq/utils';

import { envs } from '../env.js';
import { drainLambdaKeepWarm, exec, startRun } from './lambdaKeepWarm.js';

import type { DBPlan } from '@nangohq/types';

const DAY_MS = 24 * 60 * 60 * 1000;
const ACCOUNT_AGE_MS = 10 * DAY_MS;
const EXECUTION_WINDOW_MS = 20 * DAY_MS;

const NEW_ACCOUNT_MS = ACCOUNT_AGE_MS / 2;
const OLD_ACCOUNT_MS = ACCOUNT_AGE_MS * 2;
const RECENT_EXECUTION_MS = EXECUTION_WINDOW_MS / 2;
const STALE_EXECUTION_MS = EXECUTION_WINDOW_MS * 2;
const BETWEEN_WINDOWS_MS = (ACCOUNT_AGE_MS + EXECUTION_WINDOW_MS) / 2;

async function seedEnv({
    plan,
    accountAgeMs = OLD_ACCOUNT_MS,
    executionAgesMs = [],
    suspended = false
}: {
    plan?: Partial<DBPlan>;
    accountAgeMs?: number;
    /** One connection per entry, with last_execution_at set this many ms ago (null = never executed) */
    executionAgesMs?: (number | null)[];
    suspended?: boolean;
}): Promise<number> {
    const seed = await seeders.seedAccountEnvAndUser();
    (await updatePlan(db.knex, { id: seed.plan.id, lambda_tenant_isolation: true, ...plan })).unwrap();
    await db
        .knex('_nango_accounts')
        .where({ id: seed.account.id })
        .update({ created_at: new Date(Date.now() - accountAgeMs), suspended_at: suspended ? new Date() : null });

    if (executionAgesMs.length > 0) {
        const connectionIds = await seeders.createConnectionSeeds(seed.env);
        for (const [i, age] of executionAgesMs.entries()) {
            await db
                .knex('_nango_connections')
                .where({ id: connectionIds[i]! })
                .update({ last_execution_at: age === null ? null : new Date(Date.now() - age) });
        }
    }
    return seed.env.id;
}

async function warmedEnvironmentIds(): Promise<Set<number>> {
    const publish = vi.spyOn(pubsub.publisher, 'publish').mockResolvedValue(Ok(undefined));
    await exec();
    return new Set(publish.mock.calls.map(([event]) => (event.payload as { environmentId: number }).environmentId));
}

describe('lambdaKeepWarm cron exec', () => {
    // Ensure cron is not set to 0 so lock can be acquired.
    const original = {
        cronMinutes: envs.CRON_LAMBDA_KEEP_WARM_EVERY_MINUTES,
        accountAgeMs: envs.LAMBDA_KEEP_WARM_ACCOUNT_AGE_MS,
        executionWindowMs: envs.LAMBDA_KEEP_WARM_EXECUTION_WINDOW_MS
    };

    beforeAll(async () => {
        await multipleMigrations();
        envs.CRON_LAMBDA_KEEP_WARM_EVERY_MINUTES = 5;
        envs.LAMBDA_KEEP_WARM_ACCOUNT_AGE_MS = ACCOUNT_AGE_MS;
        envs.LAMBDA_KEEP_WARM_EXECUTION_WINDOW_MS = EXECUTION_WINDOW_MS;
    });

    afterAll(() => {
        envs.CRON_LAMBDA_KEEP_WARM_EVERY_MINUTES = original.cronMinutes;
        envs.LAMBDA_KEEP_WARM_ACCOUNT_AGE_MS = original.accountAgeMs;
        envs.LAMBDA_KEEP_WARM_EXECUTION_WINDOW_MS = original.executionWindowMs;
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('keeps a new free account warm', async () => {
        const envId = await seedEnv({ plan: { name: 'free' }, accountAgeMs: NEW_ACCOUNT_MS });
        expect(await warmedEnvironmentIds()).toContain(envId);
    });

    it('does not keep an old free account warm when nothing ran recently', async () => {
        const noConnections = await seedEnv({ plan: { name: 'free' } });
        const neverExecuted = await seedEnv({ plan: { name: 'free' }, executionAgesMs: [null] });
        const staleExecution = await seedEnv({ plan: { name: 'free' }, executionAgesMs: [STALE_EXECUTION_MS] });

        const warmed = await warmedEnvironmentIds();
        expect(warmed).not.toContain(noConnections);
        expect(warmed).not.toContain(neverExecuted);
        expect(warmed).not.toContain(staleExecution);
    });

    it('keeps an old free account warm when a connection in the environment ran recently', async () => {
        const envId = await seedEnv({ plan: { name: 'free' }, executionAgesMs: [STALE_EXECUTION_MS, RECENT_EXECUTION_MS] });
        expect(await warmedEnvironmentIds()).toContain(envId);
    });

    it('measures execution recency against the execution window, not the account age', async () => {
        const envId = await seedEnv({ plan: { name: 'free' }, executionAgesMs: [BETWEEN_WINDOWS_MS] });
        expect(await warmedEnvironmentIds()).toContain(envId);
    });

    it('measures account newness against the account age, not the execution window', async () => {
        const envId = await seedEnv({ plan: { name: 'free' }, accountAgeMs: BETWEEN_WINDOWS_MS });
        expect(await warmedEnvironmentIds()).not.toContain(envId);
    });

    it('only keeps the environment with the recent execution warm', async () => {
        const seed = await seeders.seedAccountEnvAndUser();
        (await updatePlan(db.knex, { id: seed.plan.id, lambda_tenant_isolation: true, name: 'free' })).unwrap();
        await db
            .knex('_nango_accounts')
            .where({ id: seed.account.id })
            .update({ created_at: new Date(Date.now() - OLD_ACCOUNT_MS) });
        const otherEnv = await seeders.createEnvironmentSeed(seed.account.id, 'prod');

        const [connectionId] = await seeders.createConnectionSeeds(seed.env);
        await db
            .knex('_nango_connections')
            .where({ id: connectionId! })
            .update({ last_execution_at: new Date(Date.now() - RECENT_EXECUTION_MS) });

        const warmed = await warmedEnvironmentIds();
        expect(warmed).toContain(seed.env.id);
        expect(warmed).not.toContain(otherEnv.id);
    });

    it('ignores deleted connections', async () => {
        const envId = await seedEnv({ plan: { name: 'free' }, executionAgesMs: [RECENT_EXECUTION_MS] });
        await db.knex('_nango_connections').where({ environment_id: envId }).update({ deleted: true, deleted_at: new Date() });

        expect(await warmedEnvironmentIds()).not.toContain(envId);
    });

    it('always keeps paid plans warm', async () => {
        const envId = await seedEnv({ plan: { name: 'pay-as-you-go' } });
        expect(await warmedEnvironmentIds()).toContain(envId);
    });

    it('skips suspended accounts whatever their plan, age or recent executions', async () => {
        const paid = await seedEnv({ plan: { name: 'pay-as-you-go' }, suspended: true });
        const newFree = await seedEnv({ plan: { name: 'free' }, accountAgeMs: NEW_ACCOUNT_MS, suspended: true });
        const recentlyExecuted = await seedEnv({ plan: { name: 'free' }, executionAgesMs: [RECENT_EXECUTION_MS], suspended: true });

        const warmed = await warmedEnvironmentIds();
        expect(warmed).not.toContain(paid);
        expect(warmed).not.toContain(newFree);
        expect(warmed).not.toContain(recentlyExecuted);
    });

    it('skips deleted environments and plans without tenant isolation', async () => {
        const deleted = await seedEnv({ plan: { name: 'pay-as-you-go' } });
        await db.knex('_nango_environments').where({ id: deleted }).update({ deleted: true });
        const noIsolation = await seedEnv({ plan: { name: 'pay-as-you-go', lambda_tenant_isolation: false } });

        const warmed = await warmedEnvironmentIds();
        expect(warmed).not.toContain(deleted);
        expect(warmed).not.toContain(noIsolation);
    });

    describe('shutdown drain', () => {
        it('publishes nothing when the signal is already aborted', async () => {
            await seedEnv({ plan: { name: 'pay-as-you-go' } });
            const publish = vi.spyOn(pubsub.publisher, 'publish').mockResolvedValue(Ok(undefined));

            const controller = new AbortController();
            controller.abort();
            await exec({ signal: controller.signal });

            expect(publish).not.toHaveBeenCalled();
        });

        it('lets an in-flight run finish when it fits in the drain timeout', async () => {
            await seedEnv({ plan: { name: 'pay-as-you-go' } });
            await seedEnv({ plan: { name: 'pay-as-you-go' } });
            const publish = vi.spyOn(pubsub.publisher, 'publish').mockImplementation(async () => {
                await new Promise((resolve) => setTimeout(resolve, 5));
                return Ok(undefined);
            });

            const expected = (await warmedEnvironmentIds()).size;
            publish.mockClear();

            const done = startRun();
            await drainLambdaKeepWarm(10_000);
            await done;

            expect(publish).toHaveBeenCalledTimes(expected);
        });

        it('stops publishing when the drain timeout is reached', async () => {
            await seedEnv({ plan: { name: 'pay-as-you-go' } });
            await seedEnv({ plan: { name: 'pay-as-you-go' } });
            await seedEnv({ plan: { name: 'pay-as-you-go' } });
            const publish = vi.spyOn(pubsub.publisher, 'publish').mockImplementation(async () => {
                await new Promise((resolve) => setTimeout(resolve, 50));
                return Ok(undefined);
            });

            const done = startRun();
            // Let the run get past the lock and query and into the publish loop.
            await vi.waitFor(() => expect(publish).toHaveBeenCalled());
            await drainLambdaKeepWarm(10);
            await done;

            const callsAtAbort = publish.mock.calls.length;
            await new Promise((resolve) => setTimeout(resolve, 200));
            expect(publish.mock.calls.length).toBe(callsAtAbort);
            expect(callsAtAbort).toBeLessThan(3);
        });

        it('still drains a long run after an overlapping run on the same pod finishes', async () => {
            await seedEnv({ plan: { name: 'pay-as-you-go' } });
            await seedEnv({ plan: { name: 'pay-as-you-go' } });
            await seedEnv({ plan: { name: 'pay-as-you-go' } });
            const publish = vi.spyOn(pubsub.publisher, 'publish').mockImplementation(async () => {
                await new Promise((resolve) => setTimeout(resolve, 50));
                return Ok(undefined);
            });

            const long = startRun();
            await vi.waitFor(() => expect(publish).toHaveBeenCalled());
            // The next tick can't take the lock, so it returns while the first run is still publishing.
            await startRun();

            await drainLambdaKeepWarm(10);
            await long;

            const callsAtAbort = publish.mock.calls.length;
            await new Promise((resolve) => setTimeout(resolve, 200));
            expect(publish.mock.calls.length).toBe(callsAtAbort);
            expect(callsAtAbort).toBeLessThan(3);
        });

        it('returns immediately when nothing is running', async () => {
            const start = Date.now();
            await drainLambdaKeepWarm(10_000);
            expect(Date.now() - start).toBeLessThan(100);
        });
    });
});
