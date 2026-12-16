import { describe, expect, it } from 'vitest';

import { isSignupDomainAllowed } from './signupDomain.js';

const open = { allowed: [], blocked: [] };

describe('isSignupDomainAllowed', () => {
    it('allows every email when no domain is listed', () => {
        expect(isSignupDomainAllowed('someone@example.com', open)).toBe(true);
    });

    it('allows a listed domain, ignoring case', () => {
        expect(isSignupDomainAllowed('Someone@Example.COM', { allowed: ['example.com'], blocked: [] })).toBe(true);
        expect(isSignupDomainAllowed('someone@other.com', { allowed: ['other.com', 'example.com'], blocked: [] })).toBe(true);
    });

    it('rejects an unlisted domain', () => {
        expect(isSignupDomainAllowed('someone@gmail.com', { allowed: ['example.com'], blocked: [] })).toBe(false);
    });

    it('rejects subdomains and look-alikes of a listed domain', () => {
        const rules = { allowed: ['example.com'], blocked: [] };
        expect(isSignupDomainAllowed('someone@eu.example.com', rules)).toBe(false);
        expect(isSignupDomainAllowed('someone@notexample.com', rules)).toBe(false);
        expect(isSignupDomainAllowed('someone@example.com.evil.io', rules)).toBe(false);
    });

    it('uses the part after the last @', () => {
        expect(isSignupDomainAllowed('"a@example.com"@evil.io', { allowed: ['example.com'], blocked: [] })).toBe(false);
    });

    it('rejects a value without @', () => {
        expect(isSignupDomainAllowed('example.com', open)).toBe(false);
    });

    it('rejects a blocked domain, ignoring case, but not its subdomains', () => {
        const rules = { allowed: [], blocked: ['spam.example'] };
        expect(isSignupDomainAllowed('someone@Spam.Example', rules)).toBe(false);
        expect(isSignupDomainAllowed('someone@eu.spam.example', rules)).toBe(true);
    });

    it('lets a blocked domain win over an allowed one', () => {
        expect(isSignupDomainAllowed('someone@example.com', { allowed: ['example.com'], blocked: ['example.com'] })).toBe(false);
    });
});
