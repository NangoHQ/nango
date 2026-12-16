import { describe, expect, it } from 'vitest';

import { isSignupDomainAllowed } from './signupDomain.js';

describe('isSignupDomainAllowed', () => {
    it('allows every email when no domain is listed', () => {
        expect(isSignupDomainAllowed('someone@example.com', [])).toBe(true);
    });

    it('allows a listed domain, ignoring case', () => {
        expect(isSignupDomainAllowed('Someone@Example.COM', ['example.com'])).toBe(true);
        expect(isSignupDomainAllowed('someone@other.com', ['other.com', 'example.com'])).toBe(true);
    });

    it('rejects an unlisted domain', () => {
        expect(isSignupDomainAllowed('someone@gmail.com', ['example.com'])).toBe(false);
    });

    it('rejects subdomains and look-alikes of a listed domain', () => {
        expect(isSignupDomainAllowed('someone@eu.example.com', ['example.com'])).toBe(false);
        expect(isSignupDomainAllowed('someone@notexample.com', ['example.com'])).toBe(false);
        expect(isSignupDomainAllowed('someone@example.com.evil.io', ['example.com'])).toBe(false);
    });

    it('uses the part after the last @', () => {
        expect(isSignupDomainAllowed('"a@example.com"@evil.io', ['example.com'])).toBe(false);
    });

    it('rejects a value without @', () => {
        expect(isSignupDomainAllowed('example.com', ['example.com'])).toBe(false);
    });
});
