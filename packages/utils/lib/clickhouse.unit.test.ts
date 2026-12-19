import { describe, expect, it, vi } from 'vitest';

import { clickhouseMirror } from './clickhouse.js';

const enabled = () => Promise.resolve(true);

describe('clickhouseMirror', () => {
    it('builds nothing without a url', () => {
        const build = vi.fn();
        expect(clickhouseMirror(undefined, build, enabled)).toBeNull();
        expect(build).not.toHaveBeenCalled();
    });

    it('returns what the url builds with the switch', () => {
        expect(clickhouseMirror('http://mirror:8123', (url) => ({ url }), enabled)).toEqual({ client: { url: 'http://mirror:8123' }, enabled });
    });

    it('returns null instead of throwing when the client cannot be built', () => {
        expect(
            clickhouseMirror(
                'not a url',
                () => {
                    throw new Error('ClickHouse URL is malformed');
                },
                enabled
            )
        ).toBeNull();
    });
});
