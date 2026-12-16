/**
 * Whether an email may create a new team. An empty list allows every domain.
 * Matches the exact domain: `example.com` doesn't allow `eu.example.com`.
 */
export function isSignupDomainAllowed(email: string, allowedDomains: readonly string[]): boolean {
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
