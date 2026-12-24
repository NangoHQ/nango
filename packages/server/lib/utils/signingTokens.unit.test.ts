import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getPasswordResetSigningToken, getSessionSigningToken } from './signingTokens.js';

const mocks = vi.hoisted(() => ({ envs: {} as Record<string, string | undefined>, encryptionKey: '' }));

vi.mock('../env.js', () => ({ envs: mocks.envs, dek: { get: () => mocks.encryptionKey } }));

describe('signing tokens', () => {
    beforeEach(() => {
        mocks.envs['NANGO_SESSION_SIGNING_TOKEN'] = undefined;
        mocks.envs['NANGO_PASSWORD_RESET_SIGNING_TOKEN'] = undefined;
        mocks.encryptionKey = 'encryption-key';
    });

    it('prefers the configured tokens', () => {
        mocks.envs['NANGO_SESSION_SIGNING_TOKEN'] = 'session-token';
        mocks.envs['NANGO_PASSWORD_RESET_SIGNING_TOKEN'] = 'reset-token';
        expect(getSessionSigningToken()).toBe('session-token');
        expect(getPasswordResetSigningToken()).toBe('reset-token');
    });

    it('derives fixed, distinct tokens from the encryption key', () => {
        // Pinned: a change here signs everyone out and breaks pending reset links.
        expect(getSessionSigningToken()).toMatchInlineSnapshot(`"WuxEhAu7XTm086LA5_-bXJi-treXFJHaqy3rtdgjmSg"`);
        expect(getPasswordResetSigningToken()).toMatchInlineSnapshot(`"5k4W3VFH14SOgB0jXLl8wG2hs8kYd0mMc9wsge8lhMA"`);
        expect(getSessionSigningToken()).not.toBe(getPasswordResetSigningToken());
    });

    it('derives different tokens from a different encryption key', () => {
        const before = getSessionSigningToken();
        mocks.encryptionKey = 'another-key';
        expect(getSessionSigningToken()).not.toBe(before);
    });

    it('throws when there is neither a token nor an encryption key', () => {
        mocks.encryptionKey = '';
        expect(() => getSessionSigningToken()).toThrowError(/NANGO_SESSION_SIGNING_TOKEN is required/);
        expect(() => getPasswordResetSigningToken()).toThrowError(/NANGO_PASSWORD_RESET_SIGNING_TOKEN is required/);
    });
});
