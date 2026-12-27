import { describe, expect, it } from 'vitest';

import { validateCheckpoint } from './checkpoint.js';

describe('validateCheckpoint', () => {
    it('accepts flat string, number, and boolean values', () => {
        const checkpoint = { cursor: 'next', page: 2, complete: false };
        expect(validateCheckpoint(checkpoint)).toEqual(checkpoint);
    });

    it('accepts an empty checkpoint', () => {
        expect(validateCheckpoint({})).toEqual({});
    });

    it.each([null, undefined, [], 'cursor', 1, { nested: {} }, { values: [] }, { cursor: null }])('rejects invalid checkpoints: %j', (checkpoint) => {
        expect(() => validateCheckpoint(checkpoint)).toThrow('Invalid checkpoint:');
    });
});
