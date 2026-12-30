const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const EXPIRING_SOON_MS = 3 * DAY_MS;

export type ApiKeyExpiry = { status: 'never' } | { status: 'active' | 'expiring_soon'; timeLeft: string } | { status: 'expired' };

const relativeTime = new Intl.RelativeTimeFormat('en', { numeric: 'always' });

export function formatTimeLeft(ms: number): string {
    if (ms >= DAY_MS) return relativeTime.format(Math.floor(ms / DAY_MS), 'day');
    if (ms >= HOUR_MS) return relativeTime.format(Math.floor(ms / HOUR_MS), 'hour');
    return relativeTime.format(Math.max(1, Math.floor(ms / MINUTE_MS)), 'minute');
}

export function getApiKeyExpiry(expiresAt: string | null, now: number = Date.now()): ApiKeyExpiry {
    if (!expiresAt) return { status: 'never' };
    const msLeft = new Date(expiresAt).getTime() - now;
    if (msLeft <= 0) return { status: 'expired' };
    return { status: msLeft < EXPIRING_SOON_MS ? 'expiring_soon' : 'active', timeLeft: formatTimeLeft(msLeft) };
}

export const EXPIRY_CHOICES = [
    { value: 'never', label: 'Never' },
    { value: '30', label: '30 days' },
    { value: '90', label: '90 days' },
    { value: '365', label: '1 year' },
    { value: 'custom', label: 'Custom date' }
] as const;

export type ExpiryChoice = (typeof EXPIRY_CHOICES)[number]['value'];

export type ChosenExpiry = { expiresAt: string | null; error: null } | { expiresAt: null; error: string };

/** A custom date expires the key at the end of that day in the browser's timezone. */
export function getChosenExpiry(choice: ExpiryChoice, customDate: string, now: number = Date.now()): ChosenExpiry {
    if (choice === 'never') return { expiresAt: null, error: null };
    if (choice !== 'custom') return { expiresAt: new Date(now + Number(choice) * DAY_MS).toISOString(), error: null };

    const endOfDay = new Date(`${customDate}T23:59:59`).getTime();
    if (Number.isNaN(endOfDay)) return { expiresAt: null, error: 'Pick a date.' };
    if (endOfDay <= now) return { expiresAt: null, error: 'Pick a date in the future.' };
    return { expiresAt: new Date(endOfDay).toISOString(), error: null };
}
