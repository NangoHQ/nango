import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { envs } from '../env.js';

// Overwritten weekly from upstream: add our own domains to AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS, not this file.
export const disposableDomainsPath = path.join(fileURLToPath(import.meta.url), '../../../disposable-email-domains.txt');

const publicBlocklist = new Set(fs.readFileSync(disposableDomainsPath, 'utf8').split('\n').filter(Boolean));

function getDomain(email: string): string | null {
    const at = email.lastIndexOf('@');
    if (at === -1) {
        return null;
    }
    return (
        email
            .slice(at + 1)
            .trim()
            .toLowerCase() || null
    );
}

/**
 * Whether an email may create a new team: not disposable or blocked, and on an allowed domain.
 * Invitations skip this check.
 */
export function isSignupEmailDomainAllowed(email: string): boolean {
    return !isDisposable(email) && isAllowed(email);
}

/**
 * Whether the email's domain, or a parent of it, is on the public disposable list or AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS.
 */
export function isDisposable(email: string, blockedDomains: readonly string[] = envs.AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS): boolean {
    const domain = getDomain(email);
    if (!domain) {
        return false;
    }
    // Bounds the quadratic suffix walk below: z.string().email() has no length limit.
    if (domain.length > 253) {
        return true;
    }
    const labels = domain.split('.');
    for (let i = 0; i < labels.length - 1; i++) {
        const candidate = labels.slice(i).join('.');
        if (publicBlocklist.has(candidate) || blockedDomains.includes(candidate)) {
            return true;
        }
    }
    return false;
}

/**
 * Whether the email's domain is on AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS. An empty list allows every domain.
 * Matches the exact domain: `example.com` doesn't cover `eu.example.com`.
 */
export function isAllowed(email: string, allowedDomains: readonly string[] = envs.AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS): boolean {
    if (allowedDomains.length === 0) {
        return true;
    }
    const domain = getDomain(email);
    return domain !== null && allowedDomains.includes(domain);
}
