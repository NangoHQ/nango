import { describe, expect, it } from 'vitest';

import { addQueryParams, getUserAgent } from './utils.js';

const regex = 'nango-node-client/[0-9.]+ .[a-z0-9]+/[0-9a-zA-Z.-]+; node.js/[0-9.]+.';
describe('getUserAgent', () => {
    it('should output default user agent', () => {
        expect(getUserAgent()).toMatch(new RegExp(regex));
    });
    it('should output additional user agent ', () => {
        expect(getUserAgent('cli')).toMatch(new RegExp(`${regex}; cli`));
    });
});

describe('addQueryParams', () => {
    it('appends all array values as repeated query parameters', () => {
        const url = new URL('https://api.nango.dev/providers');
        addQueryParams(url, { tag: ['alpha', 'beta', 'gamma'], limit: '10', empty: undefined, nothing: null });
        expect(url.searchParams.getAll('tag')).toStrictEqual(['alpha', 'beta', 'gamma']);
        expect(url.searchParams.get('limit')).toBe('10');
        expect(url.searchParams.has('empty')).toBe(false);
        expect(url.searchParams.has('nothing')).toBe(false);
    });
});
