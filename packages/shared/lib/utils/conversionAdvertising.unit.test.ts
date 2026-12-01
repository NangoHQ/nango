import { describe, expect, it } from 'vitest';

import { conversionAdvertising, isUpgradeFromFree } from './conversionAdvertising.js';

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

describe('isUpgradeFromFree', () => {
    it('counts the first move to a paid plan', () => {
        expect(isUpgradeFromFree({ previousPlan: 'free', plan: 'pay-as-you-go', isDowngrade: false })).toBe(true);
    });

    it('ignores paid-to-paid changes and downgrades', () => {
        expect(isUpgradeFromFree({ previousPlan: 'pay-as-you-go', plan: 'enterprise', isDowngrade: false })).toBe(false);
        expect(isUpgradeFromFree({ previousPlan: 'pay-as-you-go', plan: 'free', isDowngrade: true })).toBe(false);
        expect(isUpgradeFromFree({ previousPlan: 'free', plan: 'free-uncapped', isDowngrade: false })).toBe(false);
    });
});
