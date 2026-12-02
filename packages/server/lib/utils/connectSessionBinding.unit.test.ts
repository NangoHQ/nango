import { describe, expect, it } from 'vitest';

import { computeBindingToken, CONNECT_SESSION_BINDING_COOKIE, readBindingCookies, resolveBindingKey, verifyBindingToken } from './connectSessionBinding.js';

describe('resolveBindingKey', () => {
    it('returns null when neither a dedicated secret nor a DEK is configured', () => {
        expect(resolveBindingKey({ secret: undefined, dek: '' })).toBeNull();
    });

    it('prefers the dedicated secret over the DEK', () => {
        const fromSecret = resolveBindingKey({ secret: 'secret', dek: 'dek' });
        const fromSecretOnly = resolveBindingKey({ secret: 'secret', dek: '' });
        const fromDek = resolveBindingKey({ secret: undefined, dek: 'dek' });
        expect(fromSecret?.equals(fromSecretOnly!)).toBe(true);
        expect(fromSecret?.equals(fromDek!)).toBe(false);
    });

    it('derives a 32 byte key that differs from the raw secret', () => {
        const key = resolveBindingKey({ secret: undefined, dek: 'dek' })!;
        expect(key.length).toBe(32);
        expect(key.toString('utf8')).not.toBe('dek');
    });
});

describe('computeBindingToken / verifyBindingToken', () => {
    const key = resolveBindingKey({ secret: 'test-secret', dek: '' })!;

    it('is deterministic for a session id and base64url encoded', () => {
        const a = computeBindingToken({ key, sessionId: 42 });
        const b = computeBindingToken({ key, sessionId: 42 });
        expect(a).toBe(b);
        expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('differs across session ids and keys', () => {
        const otherKey = resolveBindingKey({ secret: 'other-secret', dek: '' })!;
        expect(computeBindingToken({ key, sessionId: 42 })).not.toBe(computeBindingToken({ key, sessionId: 43 }));
        expect(computeBindingToken({ key, sessionId: 42 })).not.toBe(computeBindingToken({ key: otherKey, sessionId: 42 }));
    });

    it('accepts the token issued for the session and rejects anything else', () => {
        const token = computeBindingToken({ key, sessionId: 42 });
        expect(verifyBindingToken({ key, sessionId: 42, received: token })).toBe(true);
        expect(verifyBindingToken({ key, sessionId: 43, received: token })).toBe(false);
        expect(verifyBindingToken({ key, sessionId: 42, received: token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A') })).toBe(false);
        expect(verifyBindingToken({ key, sessionId: 42, received: '' })).toBe(false);
        expect(verifyBindingToken({ key, sessionId: 42, received: undefined })).toBe(false);
    });
});

describe('readBindingCookies', () => {
    it('returns every value sent under the binding cookie name, and nothing else', () => {
        const header = `a=1; ${CONNECT_SESSION_BINDING_COOKIE}=first; ${CONNECT_SESSION_BINDING_COOKIE}_other=x;${CONNECT_SESSION_BINDING_COOKIE}=second`;
        expect(readBindingCookies(header)).toStrictEqual(['first', 'second']);
    });

    it('returns an empty list without a header or a binding cookie', () => {
        expect(readBindingCookies(undefined)).toStrictEqual([]);
        expect(readBindingCookies('a=1; b=2')).toStrictEqual([]);
        expect(readBindingCookies(`${CONNECT_SESSION_BINDING_COOKIE}=`)).toStrictEqual([]);
    });
});
