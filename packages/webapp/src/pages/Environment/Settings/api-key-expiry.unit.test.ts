import { describe, expect, it } from 'vitest';

import { getApiKeyExpiry } from './api-key-expiry';

const NOW = Date.parse('2026-12-14T12:00:00Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function expiresIn(ms: number): string {
    return new Date(NOW + ms).toISOString();
}

describe('getApiKeyExpiry', () => {
    it('says nothing about a key without an expiry', () => {
        expect(getApiKeyExpiry(null, NOW)).toEqual({ status: 'never' });
    });

    it('shows days left while the expiry is 3 days away or more', () => {
        expect(getApiKeyExpiry(expiresIn(6 * DAY + 23 * HOUR), NOW)).toEqual({ status: 'active', timeLeft: 'in 6 days' });
        expect(getApiKeyExpiry(expiresIn(3 * DAY), NOW)).toEqual({ status: 'active', timeLeft: 'in 3 days' });
    });

    it('warns under 3 days, without ever reading "in 3 days"', () => {
        expect(getApiKeyExpiry(expiresIn(3 * DAY - 1), NOW)).toEqual({ status: 'expiring_soon', timeLeft: 'in 2 days' });
    });

    it('switches to hours, then minutes, on the last day', () => {
        expect(getApiKeyExpiry(expiresIn(23 * HOUR + 59 * 60 * 1000), NOW)).toEqual({ status: 'expiring_soon', timeLeft: 'in 23 hours' });
        expect(getApiKeyExpiry(expiresIn(HOUR), NOW)).toEqual({ status: 'expiring_soon', timeLeft: 'in 1 hour' });
        expect(getApiKeyExpiry(expiresIn(59 * 60 * 1000), NOW)).toEqual({ status: 'expiring_soon', timeLeft: 'in 59 minutes' });
    });

    it('never reads "in 0 minutes" in the last minute', () => {
        expect(getApiKeyExpiry(expiresIn(10 * 1000), NOW)).toEqual({ status: 'expiring_soon', timeLeft: 'in 1 minute' });
    });

    it('is expired from the expiry time on', () => {
        expect(getApiKeyExpiry(expiresIn(0), NOW)).toEqual({ status: 'expired' });
        expect(getApiKeyExpiry(expiresIn(-DAY), NOW)).toEqual({ status: 'expired' });
    });
});
