import { envs } from '../env.js';

/**
 * Whether an email may create a new team under AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS. An empty list allows every domain.
 * Matches the exact domain: `example.com` doesn't cover `eu.example.com`.
 */
export function isSignupDomainAllowed(email: string, allowedDomains: readonly string[] = envs.AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS): boolean {
    if (allowedDomains.length === 0) {
        return true;
    }
    const at = email.lastIndexOf('@');
    if (at === -1) {
        return false;
    }
    const domain = email
        .slice(at + 1)
        .trim()
        .toLowerCase();
    return allowedDomains.includes(domain);
}
