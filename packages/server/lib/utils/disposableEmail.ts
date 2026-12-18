import { disposableEmailBlocklistSet } from 'disposable-email-domains-js';

import { envs } from '../env.js';

const publicBlocklist = disposableEmailBlocklistSet();

export function isDisposableEmail(email: string): boolean {
    const domain = email.split('@').pop()?.trim().toLowerCase();
    if (!domain) {
        return false;
    }
    return publicBlocklist.has(domain) || envs.AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS.some((blocked) => domain === blocked || domain.endsWith(`.${blocked}`));
}
