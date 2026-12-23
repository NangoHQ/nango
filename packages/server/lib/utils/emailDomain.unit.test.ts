import fs from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { envs } from '../env.js';
import { disposableDomainsPath, isAllowed, isDisposable, isSignupEmailDomainAllowed } from './emailDomain.js';

vi.mock('../env.js', () => ({
    envs: { AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS: ['blocked.example'], AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS: [] as string[] }
}));

describe('isDisposable', () => {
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
        expect(isDisposable(email)).toBe(true);
    });

    it.each(['a@gmail.com', 'a@nango.dev', 'a@nangomailinator.com', 'a@notblocked.example', 'a@blocked.example.com', 'a@com', 'a'])('allows %s', (email) => {
        expect(isDisposable(email)).toBe(false);
    });

    it('flags a domain longer than DNS allows without walking its labels', () => {
        const start = performance.now();
        expect(isDisposable(`a@${'a.'.repeat(200_000)}com`)).toBe(true);
        expect(performance.now() - start).toBeLessThan(100);
    });

    it.each(['maxxspace.com', 'euploading.com', 'uqu.me', 'ethereal.email'])('flags %s from the public list alone', (domain) => {
        expect(isDisposable(`a@${domain}`)).toBe(true);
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
        expect(isDisposable(`a@${domain}`)).toBe(false);
    });
});

describe('isAllowed', () => {
    it('allows every email when no domain is listed', () => {
        expect(isAllowed('someone@example.com', [])).toBe(true);
    });

    it('allows a listed domain, ignoring case', () => {
        expect(isAllowed('Someone@Example.COM', ['example.com'])).toBe(true);
        expect(isAllowed('someone@other.com', ['other.com', 'example.com'])).toBe(true);
    });

    it('rejects an unlisted domain', () => {
        expect(isAllowed('someone@gmail.com', ['example.com'])).toBe(false);
    });

    it('rejects subdomains and look-alikes of a listed domain', () => {
        expect(isAllowed('someone@eu.example.com', ['example.com'])).toBe(false);
        expect(isAllowed('someone@notexample.com', ['example.com'])).toBe(false);
        expect(isAllowed('someone@example.com.evil.io', ['example.com'])).toBe(false);
    });

    it('uses the part after the last @', () => {
        expect(isAllowed('"a@example.com"@evil.io', ['example.com'])).toBe(false);
    });

    it('rejects a value without @', () => {
        expect(isAllowed('example.com', ['example.com'])).toBe(false);
    });
});

describe('isSignupEmailDomainAllowed', () => {
    afterEach(() => {
        envs.AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS = [];
    });

    it('allows a permanent email when no domain is listed', () => {
        expect(isSignupEmailDomainAllowed('a@example.com')).toBe(true);
    });

    it('rejects a disposable or blocked email', () => {
        expect(isSignupEmailDomainAllowed('a@mailinator.com')).toBe(false);
        expect(isSignupEmailDomainAllowed('a@blocked.example')).toBe(false);
    });

    it('rejects an email outside the allowed domains', () => {
        envs.AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS = ['example.com'];
        expect(isSignupEmailDomainAllowed('a@example.com')).toBe(true);
        expect(isSignupEmailDomainAllowed('a@other.example')).toBe(false);
    });

    it('rejects a blocked email even on an allowed domain', () => {
        envs.AUTH_SIGNUP_ALLOWED_EMAIL_DOMAINS = ['blocked.example'];
        expect(isSignupEmailDomainAllowed('a@blocked.example')).toBe(false);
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
