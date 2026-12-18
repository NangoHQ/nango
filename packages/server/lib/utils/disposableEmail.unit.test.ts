import { describe, expect, it, vi } from 'vitest';

import { isDisposableEmail } from './disposableEmail.js';

vi.mock('../env.js', () => ({
    envs: { AUTH_SIGNUP_BLOCKED_EMAIL_DOMAINS: ['blocked.example'] }
}));

describe('isDisposableEmail', () => {
    it.each(['a@1secmail.net', 'a@mailinator.com', 'a@blocked.example', 'a@Blocked.EXAMPLE', 'a@sub.blocked.example', 'a@deep.sub.Blocked.example'])(
        'flags %s',
        (email) => {
            expect(isDisposableEmail(email)).toBe(true);
        }
    );

    it.each(['a@gmail.com', 'a@nango.dev', 'a@nangomailinator.com', 'a@notblocked.example', 'a@blocked.example.com', 'a@acme.us.to', 'a'])(
        'allows %s',
        (email) => {
            expect(isDisposableEmail(email)).toBe(false);
        }
    );
});
