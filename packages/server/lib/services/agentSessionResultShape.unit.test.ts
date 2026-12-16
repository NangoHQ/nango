import { describe, expect, it } from 'vitest';

import { describeResult, describeShape, exampleQuery } from './agentSessionResultShape.js';

describe('describeShape', () => {
    it('outlines arrays of objects with lengths, optional keys, dates and long strings', () => {
        const value = {
            emails: [
                { id: 'msg_0', date: '2026-11-01T00:00:00.000Z', body: 'x'.repeat(1_000), labels: ['inbox'] },
                { id: 'msg_1', date: '2026-11-02T00:00:00.000Z', body: 'y'.repeat(1_000), cc: null }
            ],
            next_cursor: null
        };

        expect(describeShape(value)).toBe(`{
  emails: {
    id: string;
    date: string /* ISO date */;
    body: string /* ~1000 chars */;
    labels?: string[] /* 1 items */;
    cc?: null;
  }[] /* 2 items */;
  next_cursor: null;
}`);
    });

    it('unions mixed types and wraps union items in parentheses', () => {
        expect(describeShape([1, 'a', null])).toBe('(string | number | null)[] /* 3 items */');
        expect(describeShape({ 'weird key': 1 })).toBe('{\n  "weird key": number;\n}');
    });

    it('caps very wide objects', () => {
        const wide = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, i]));
        expect(describeShape(wide)).toContain('/* 10 more keys */');
    });

    it('marks objects past the depth limit instead of showing them as empty', () => {
        expect(describeShape(nested(9, { a: 1 }))).toContain('{ /* too deep to outline */ }');
        expect(describeShape({ a: {} })).toBe('{\n  a: {};\n}');
    });
});

describe('describeResult', () => {
    it('samples the first items and clips long strings', () => {
        const { sample } = describeResult({ items: Array.from({ length: 10 }, (_, i) => ({ i, text: 'z'.repeat(500) })) });
        expect(sample).toEqual({
            items: [{ i: 0, text: `${'z'.repeat(120)}… (500 chars)` }, { i: 1, text: `${'z'.repeat(120)}… (500 chars)` }, '… 8 more items']
        });
    });

    it('stays structured past the depth limit', () => {
        const { sample } = describeResult(nested(8, { rows: Array.from({ length: 500 }, (_, i) => ({ i, text: 'z'.repeat(500) })) }));

        expect(typeof sample).toBe('object');
        expect(JSON.stringify(sample)).toContain('"… object with 1 keys"');
    });

    it('caps the keys of very wide objects so the sample stays structured', () => {
        const wide = Object.fromEntries(Array.from({ length: 5_000 }, (_, i) => [`id_${i}`, { i }]));
        const { sample } = describeResult(wide) as { sample: Record<string, unknown> };

        expect(Object.keys(sample)).toHaveLength(41);
        expect(sample['…']).toBe('4960 more keys');
    });
});

function nested(levels: number, leaf: unknown): unknown {
    return levels === 0 ? leaf : { child: nested(levels - 1, leaf) };
}

describe('exampleQuery', () => {
    it('slices a top-level array or string', () => {
        expect(exampleQuery([1, 2, 3])).toBe('return result.slice(0, 20)');
        expect(exampleQuery('a long body')).toBe('return result.slice(0, 4000)');
    });

    it('slices the largest top-level array or string of an object', () => {
        expect(exampleQuery({ nextCursor: 'abc', emails: [{ subject: 'a long enough subject line' }] })).toBe('return result.emails.slice(0, 20)');
        expect(exampleQuery({ id: 'thread-1', labels: ['inbox'], body: 'x'.repeat(5_000) })).toBe('return result.body.slice(0, 4000)');
    });

    it('finds the largest array or string inside wrapping objects', () => {
        expect(exampleQuery({ data: { items: [{ id: 1 }, { id: 2 }] } })).toBe('return result.data.items.slice(0, 20)');
        expect(exampleQuery({ cursor: 'next-page', response: { meta: { took: 3 }, messages: ['hello there'] } })).toBe(
            'return result.response.messages.slice(0, 20)'
        );
    });

    it('stops three objects down', () => {
        expect(exampleQuery({ a: { b: { c: ['found'] } } })).toBe('return result.a.b.c.slice(0, 20)');
        expect(exampleQuery({ a: { b: { c: { d: ['too deep'] } } } })).toBeNull();
    });

    it('uses bracket notation for a key that is not an identifier', () => {
        expect(exampleQuery({ 'first-name': ['Ada'] })).toBe('return result["first-name"].slice(0, 20)');
    });

    it('skips a key too long for a query or with a backtick', () => {
        expect(exampleQuery({ ['k'.repeat(65)]: ['a'.repeat(100)], items: ['b'] })).toBe('return result.items.slice(0, 20)');
        expect(exampleQuery({ 'a`b': ['x'] })).toBeNull();
    });

    it('gives no example when there is nothing to slice', () => {
        expect(exampleQuery({ count: 3, total: 10 })).toBeNull();
        expect(exampleQuery(42)).toBeNull();
        expect(exampleQuery(null)).toBeNull();
    });
});
