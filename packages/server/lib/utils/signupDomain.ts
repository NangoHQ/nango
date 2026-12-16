import { envs } from '../env.js';

export interface SignupDomainRules {
    /** Empty allows every domain. */
    allowed: readonly string[];
    blocked: readonly string[];
}

/**
 * Whether an email may create a new team under AUTH_SIGNUP_ALLOWED_DOMAINS and AUTH_SIGNUP_BLOCKED_DOMAINS.
 * Matches the exact domain: `example.com` doesn't cover `eu.example.com`.
 */
export function isSignupDomainAllowed(
    email: string,
    rules: SignupDomainRules = { allowed: envs.AUTH_SIGNUP_ALLOWED_DOMAINS, blocked: envs.AUTH_SIGNUP_BLOCKED_DOMAINS }
): boolean {
    const at = email.lastIndexOf('@');
    if (at === -1) {
        return false;
    }
    const domain = email
        .slice(at + 1)
        .trim()
        .toLowerCase();
    if (rules.blocked.includes(domain)) {
        return false;
    }
    return rules.allowed.length === 0 || rules.allowed.includes(domain);
}
