import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import { conversionAdvertising, FREE_PLAN_CODES, isPaidPlan } from './conversionAdvertising.js';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const backfill = require('../../../database/lib/migration-helpers/backfillConversionMarkers.cjs') as { FREE_PLAN_CODES: string[] };

const day = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 1);

describe('conversionAdvertising', () => {
    it('keeps a click younger than 90 days', () => {
        const clickAt = now - 10 * day;
        expect(
            conversionAdvertising(
                {
                    advertising_consent_method: 'explicit',
                    advertising_consent_timestamp: new Date(clickAt).toISOString(),
                    advertising_fbc: `fb.1.${clickAt}.abc`
                },
                now
            )
        ).toStrictEqual({
            advertising_consent_method: 'explicit',
            advertising_consent_timestamp: new Date(clickAt).toISOString(),
            advertising_fbc: `fb.1.${clickAt}.abc`
        });
    });

    it('drops a click older than 90 days', () => {
        const clickAt = now - 91 * day;
        expect(
            conversionAdvertising(
                {
                    advertising_consent_method: 'explicit',
                    advertising_consent_timestamp: new Date(clickAt).toISOString(),
                    advertising_fbc: `fb.1.${clickAt}.abc`
                },
                now
            )
        ).toBeUndefined();
    });

    it('keeps only the fresh click when one is stale', () => {
        const old = now - 100 * day;
        const recent = now - day;
        const result = conversionAdvertising(
            {
                advertising_consent_method: 'implied',
                advertising_consent_timestamp: new Date(recent).toISOString(),
                advertising_fbc: `fb.1.${old}.abc`,
                advertising_oppref: 'ref',
                advertising_oppref_click_timestamp: new Date(recent).toISOString()
            },
            now
        );
        expect(result).not.toHaveProperty('advertising_fbc');
        expect(result).toMatchObject({ advertising_oppref: 'ref' });
    });

    it('returns nothing without a stored click', () => {
        expect(conversionAdvertising(null, now)).toBeUndefined();
        expect(conversionAdvertising(undefined, now)).toBeUndefined();
    });
});

describe('isPaidPlan', () => {
    it('treats every $0 plan as free and everything else as paid', () => {
        expect(isPaidPlan('free')).toBe(false);
        expect(isPaidPlan('free-uncapped')).toBe(false);
        expect(isPaidPlan('startup-deal')).toBe(false);
        expect(isPaidPlan('pay-as-you-go')).toBe(true);
        expect(isPaidPlan('enterprise')).toBe(true);
    });

    it('uses the same free plans as the migration backfill', () => {
        expect([...backfill.FREE_PLAN_CODES].sort()).toStrictEqual([...FREE_PLAN_CODES].sort());
    });
});
