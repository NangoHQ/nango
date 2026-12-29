import { afterEach, describe, expect, it, vi } from 'vitest';

import { hasMessageType, randomUUID } from './utils';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('hasMessageType', () => {
    it('accepts an object with a type', () => {
        expect(hasMessageType({ type: 'session_token', sessionToken: 'abc' })).toBe(true);
    });

    it.each([
        ['a string', '$#@page_changed:089248775b8349e99aa1fe3ff40203c3@#$'],
        ['a number', 42],
        ['null', null],
        ['undefined', undefined],
        ['an object without a type', { foo: 'bar' }]
    ])('rejects %s without throwing', (_, data) => {
        expect(hasMessageType(data)).toBe(false);
    });
});

describe('randomUUID', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('returns a v4 UUID when crypto.randomUUID exists', () => {
        expect(randomUUID()).toMatch(UUID_V4);
    });

    it('returns a unique v4 UUID when crypto.randomUUID is missing', () => {
        const realCrypto = globalThis.crypto;
        const getRandomValues = vi.fn(<T extends ArrayBufferView>(array: T): T => realCrypto.getRandomValues(array as never));
        vi.stubGlobal('crypto', { getRandomValues });

        const first = randomUUID();
        const second = randomUUID();

        expect(getRandomValues).toHaveBeenCalledTimes(2);
        expect(first).toMatch(UUID_V4);
        expect(second).toMatch(UUID_V4);
        expect(first).not.toBe(second);
    });
});
