import { createRequire } from 'node:module';

import { beforeAll, describe, expect, it } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';

import { createConfigSeed } from '../seeders/config.seeder.js';
import { seedAccountEnvAndUser } from '../seeders/global.seeder.js';
import { handlePlanChanged } from '../services/plans/plans.js';
import { firstIntegrationProperties, firstPaidPlanProperties } from './conversionAdvertising.js';

import type { Knex } from '@nangohq/database';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { backfillConversionMarkers } = require('../../../database/lib/migration-helpers/backfillConversionMarkers.cjs') as {
    backfillConversionMarkers: (knex: Knex) => Promise<void>;
};

async function markers(accountId: number): Promise<{ first_paid_plan_at: Date | null; first_integration_at: Date | null }> {
    const row = await db
        .knex<{ id: number; first_paid_plan_at: Date | null; first_integration_at: Date | null }>('_nango_accounts')
        .select('first_paid_plan_at', 'first_integration_at')
        .where({ id: accountId })
        .first();
    return { first_paid_plan_at: row?.first_paid_plan_at ?? null, first_integration_at: row?.first_integration_at ?? null };
}

describe('first conversion claims', () => {
    beforeAll(async () => {
        await multipleMigrations();
    });

    it('never counts a free plan, startup-deal included, as the first paid plan', async () => {
        const { account } = await seedAccountEnvAndUser();

        expect(await firstPaidPlanProperties(account.id, 'startup-deal')).toStrictEqual({ is_first_paid_plan: false });
        expect(await firstPaidPlanProperties(account.id, 'free-uncapped')).toStrictEqual({ is_first_paid_plan: false });
        expect((await markers(account.id)).first_paid_plan_at).toBeNull();
    });

    it('sends the first paid plan once, so paid, back to free, paid again does not re-send', async () => {
        const { account } = await seedAccountEnvAndUser();

        expect((await firstPaidPlanProperties(account.id, 'pay-as-you-go')).is_first_paid_plan).toBe(true);
        expect((await firstPaidPlanProperties(account.id, 'pay-as-you-go')).is_first_paid_plan).toBe(false);
        expect((await markers(account.id)).first_paid_plan_at).not.toBeNull();
    });

    it('carries the stored signup click on the first paid plan only', async () => {
        const { account } = await seedAccountEnvAndUser();
        const clickAt = Date.now() - 60_000;
        await db
            .knex('_nango_accounts')
            .where({ id: account.id })
            .update({
                signup_advertising: {
                    advertising_consent_method: 'explicit',
                    advertising_consent_timestamp: new Date(clickAt).toISOString(),
                    advertising_fbc: `fb.1.${clickAt}.abc`
                }
            });

        expect(await firstPaidPlanProperties(account.id, 'pay-as-you-go')).toMatchObject({ is_first_paid_plan: true, advertising_fbc: `fb.1.${clickAt}.abc` });
        expect(await firstPaidPlanProperties(account.id, 'enterprise')).toStrictEqual({ is_first_paid_plan: false });
    });

    it('claims the first integration exactly once, even when two are created at the same time', async () => {
        const { env, account } = await seedAccountEnvAndUser();

        const results = await Promise.all([firstIntegrationProperties(env.id), firstIntegrationProperties(env.id)]);

        expect(results.filter((result) => result.is_first_integration === true)).toHaveLength(1);
        expect(results.filter((result) => result.is_first_integration === false)).toHaveLength(1);
        expect((await markers(account.id)).first_integration_at).not.toBeNull();
    });
});

describe('backfillConversionMarkers', () => {
    beforeAll(async () => {
        await multipleMigrations();
    });

    it('marks accounts on a paid plan now', async () => {
        const { account } = await seedAccountEnvAndUser({ plan: { name: 'pay-as-you-go' } });
        await backfillConversionMarkers(db.knex);
        expect((await markers(account.id)).first_paid_plan_at).not.toBeNull();
    });

    it('marks accounts back on free that paid before (card on file and a past move off free)', async () => {
        const { account } = await seedAccountEnvAndUser({
            plan: { name: 'free', orb_subscribed_at: new Date('2026-01-01'), stripe_customer_id: 'cus_test_paid_before' }
        });
        await backfillConversionMarkers(db.knex);
        expect((await markers(account.id)).first_paid_plan_at).not.toBeNull();
    });

    it('leaves free, free-uncapped and startup-deal accounts that never paid unmarked', async () => {
        const accounts = await Promise.all(
            (['free', 'free-uncapped', 'startup-deal'] as const).map((name) => seedAccountEnvAndUser({ plan: { name } }).then(({ account }) => account))
        );
        await backfillConversionMarkers(db.knex);
        for (const account of accounts) {
            expect((await markers(account.id)).first_paid_plan_at).toBeNull();
        }
    });

    it('does not mark free -> startup-deal -> free as paid, so the first real paid upgrade still counts', async () => {
        const { account } = await seedAccountEnvAndUser();
        // The real plan-change path: free -> startup-deal sets orb_subscribed_at even though startup-deal is free.
        (await handlePlanChanged(db.knex, account, { newPlanCode: 'startup-deal', orbSubscriptionId: 'sub_test_startup' })).unwrap();
        (await handlePlanChanged(db.knex, account, { newPlanCode: 'free', orbSubscriptionId: 'sub_test_startup' })).unwrap();
        const plan = await db
            .knex<{ account_id: number; name: string; orb_subscribed_at: Date | null }>('plans')
            .select('name', 'orb_subscribed_at')
            .where({ account_id: account.id })
            .first();
        expect(plan).toMatchObject({ name: 'free' });
        expect(plan?.orb_subscribed_at).not.toBeNull();

        await backfillConversionMarkers(db.knex);
        expect((await markers(account.id)).first_paid_plan_at).toBeNull();

        expect((await firstPaidPlanProperties(account.id, 'pay-as-you-go')).is_first_paid_plan).toBe(true);
    });

    it('marks accounts with any integration, Agent Playground ones included, like the runtime claim', async () => {
        const withIntegration = await seedAccountEnvAndUser();
        await createConfigSeed(withIntegration.env, 'github', 'github');
        const without = await seedAccountEnvAndUser();

        await backfillConversionMarkers(db.knex);

        expect((await markers(withIntegration.account.id)).first_integration_at).not.toBeNull();
        expect((await markers(without.account.id)).first_integration_at).toBeNull();
        // Already marked, so the runtime never sends it as a first integration.
        expect((await firstIntegrationProperties(withIntegration.env.id)).is_first_integration).toBe(false);
    });
});
