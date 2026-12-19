import fs from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { disposableDomainsPath, isDisposableEmail } from './disposableEmail.js';

vi.mock('../env.js', () => ({
    envs: { AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS: ['blocked.example'] }
}));

describe('isDisposableEmail', () => {
    it.each([
        'a@1secmail.net',
        'a@mailinator.com',
        'a@Mailinator.COM',
        'a@sub.mailinator.com',
        'a@acme.us.to',
        'a@blocked.example',
        'a@Blocked.EXAMPLE',
        'a@sub.blocked.example',
        'a@deep.sub.Blocked.example'
    ])('flags %s', (email) => {
        expect(isDisposableEmail(email)).toBe(true);
    });

    it.each(['a@gmail.com', 'a@nango.dev', 'a@nangomailinator.com', 'a@notblocked.example', 'a@blocked.example.com', 'a@com', 'a'])('allows %s', (email) => {
        expect(isDisposableEmail(email)).toBe(false);
    });

    it('flags a domain longer than DNS allows without walking its labels', () => {
        const start = performance.now();
        expect(isDisposableEmail(`a@${'a.'.repeat(200_000)}com`)).toBe(true);
        expect(performance.now() - start).toBeLessThan(100);
    });

    it.each(['maxxspace.com', 'euploading.com', 'uqu.me', 'ethereal.email'])('flags %s from the public list alone', (domain) => {
        expect(isDisposableEmail(`a@${domain}`)).toBe(true);
    });

    it.each([
        'gmail.com',
        'googlemail.com',
        'outlook.com',
        'hotmail.com',
        'live.com',
        'yahoo.com',
        'icloud.com',
        'me.com',
        'privaterelay.appleid.com',
        'proton.me',
        'protonmail.com',
        'pm.me',
        'duck.com',
        'simplelogin.com',
        'mozmail.com'
    ])('allows mainstream and privacy-relay provider %s', (domain) => {
        expect(isDisposableEmail(`a@${domain}`)).toBe(false);
    });
});

describe('disposable-email-domains.txt', () => {
    const lines = fs.readFileSync(disposableDomainsPath, 'utf8').split('\n').filter(Boolean);

    it('holds a full list', () => {
        expect(lines.length).toBeGreaterThan(50_000);
    });

    it('holds only lowercase domains', () => {
        expect(lines.filter((line) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(line))).toEqual([]);
    });
});
