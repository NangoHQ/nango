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
