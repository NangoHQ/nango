import { afterEach, describe, expect, it } from 'vitest';

import { getCliHeaders } from '../utils.js';
import { getCustomHeaders, parseCustomHeaders, setCustomHeaders } from './customHeaders.js';

describe('parseCustomHeaders', () => {
    it('returns nothing when no flag is passed', () => {
        expect(parseCustomHeaders(undefined).unwrap()).toStrictEqual({});
    });

    it('parses repeated headers and trims whitespace', () => {
        const res = parseCustomHeaders(['CF-Access-Client-Id: abc.access', 'CF-Access-Client-Secret:  s3cr3t:with:colons ']);
        expect(res.unwrap()).toStrictEqual({
            'CF-Access-Client-Id': 'abc.access',
            'CF-Access-Client-Secret': 's3cr3t:with:colons'
        });
    });

    it('rejects an entry without a separator and does not echo it', () => {
        const res = parseCustomHeaders(['bare-secret-value']);
        expect(res.isErr()).toBe(true);
        expect(res.isErr() && res.error.message).not.toContain('bare-secret-value');
    });

    it.each(['Bad Name: x', ': x', 'Bad(name): x'])('rejects an invalid name: %s', (entry) => {
        expect(parseCustomHeaders([entry]).isErr()).toBe(true);
    });

    it('rejects an empty value', () => {
        expect(parseCustomHeaders(['X-Empty:   ']).isErr()).toBe(true);
    });

    it.each(['X-Inject: a\r\nHost: evil', 'X-Ctrl: a\u0001b', 'X-Null: a\u0000b', 'X-Del: a\u007fb', 'price: 20€', 'X-Latin1: café'])(
        'rejects control and non-ASCII characters in the value: %j',
        (entry) => {
            expect(parseCustomHeaders([entry]).isErr()).toBe(true);
        }
    );

    it('allows a tab inside the value', () => {
        expect(parseCustomHeaders(['X-Tab: a\tb']).unwrap()).toStrictEqual({ 'X-Tab': 'a\tb' });
    });

    it.each(['Authorization: Bearer x', 'user-agent: x', 'HOST: x', 'Content-Length: 1', 'Cookie: a=b'])('rejects a reserved header: %s', (entry) => {
        expect(parseCustomHeaders([entry]).isErr()).toBe(true);
    });

    it('rejects the same header twice, case-insensitively', () => {
        expect(parseCustomHeaders(['X-A: 1', 'x-a: 2']).isErr()).toBe(true);
    });
});

describe('getCliHeaders', () => {
    afterEach(() => {
        setCustomHeaders({});
    });

    it('includes the custom headers alongside the user agent', () => {
        setCustomHeaders({ 'CF-Access-Client-Id': 'abc.access' });
        const headers = getCliHeaders();
        expect(headers['CF-Access-Client-Id']).toBe('abc.access');
        expect(headers['User-Agent']).toMatch(/^nango-cli\//);
    });

    it('does not let callers mutate the stored headers', () => {
        setCustomHeaders({ 'X-A': '1' });
        getCustomHeaders()['X-A'] = 'changed';
        expect(getCustomHeaders()).toStrictEqual({ 'X-A': '1' });
    });

    it('sends only the user agent by default', () => {
        expect(Object.keys(getCliHeaders())).toStrictEqual(['User-Agent']);
    });
});
