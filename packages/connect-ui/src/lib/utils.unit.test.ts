import { afterEach, describe, expect, it, vi } from 'vitest';

import { randomUUID } from './utils';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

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
