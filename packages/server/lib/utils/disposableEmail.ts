import { disposableEmailBlocklistSet } from 'disposable-email-domains-js';

import { envs } from '../env.js';

const blocklist = disposableEmailBlocklistSet();
blocklist.add('maxxspace.com');
blocklist.add('euploading.com');
blocklist.add('uqu.me');

/**
 * Whether the email's domain is a disposable email provider, from the package's list, the domains above,
 * or AUTH_SIGNUP_BLOCKED_DOMAINS.
 */
export function isDisposableEmail(email: string): boolean {
    const domain = email.split('@').pop()?.trim().toLowerCase();
    if (!domain) {
        return false;
    }
    return blocklist.has(domain) || envs.AUTH_SIGNUP_BLOCKED_DOMAINS.includes(domain);
}
