import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { envs } from '../env.js';

// Overwritten weekly from upstream: add our own domains to AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS, not this file.
export const disposableDomainsPath = path.join(fileURLToPath(import.meta.url), '../../../disposable-email-domains.txt');

const publicBlocklist = new Set(fs.readFileSync(disposableDomainsPath, 'utf8').split('\n').filter(Boolean));

export function isDisposableEmail(email: string): boolean {
    const domain = email.split('@').pop()?.trim().toLowerCase();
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
        if (publicBlocklist.has(candidate) || envs.AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS.includes(candidate)) {
            return true;
        }
    }
    return false;
}
