import { afterEach, describe, expect, it } from 'vitest';

import { envs } from '../env.js';
import { isDisposableEmail } from './disposableEmail.js';

describe('isDisposableEmail', () => {
    afterEach(() => {
        envs.AUTH_SIGNUP_BLOCKED_DOMAINS = [];
    });

    it.each(['a@1secmail.net', 'a@mailinator.com', 'a@maxxspace.com', 'a@MaxxSpace.COM', 'a@uqu.me'])('flags %s', (email) => {
        expect(isDisposableEmail(email)).toBe(true);
    });

    it.each(['a@gmail.com', 'a@nango.dev', 'a@nangomailinator.com', 'a@acme.us.to', 'a'])('allows %s', (email) => {
        expect(isDisposableEmail(email)).toBe(false);
    });

    it('flags a domain from AUTH_SIGNUP_BLOCKED_DOMAINS, ignoring case', () => {
        envs.AUTH_SIGNUP_BLOCKED_DOMAINS = ['spam.example'];
        expect(isDisposableEmail('a@Spam.Example')).toBe(true);
        expect(isDisposableEmail('a@eu.spam.example')).toBe(false);
    });
});
