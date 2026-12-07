import { describe, expect, it } from 'vitest';

import { fitsOnOneRow, rowWidth } from './toolbarFit';

describe('rowWidth', () => {
    it('adds a gap between visible items only', () => {
        expect(rowWidth([100, 0, 50], 6)).toBe(156);
    });

    it('is zero with nothing visible', () => {
        expect(rowWidth([0, 0], 6)).toBe(0);
    });
});

describe('fitsOnOneRow', () => {
    const base = { searchMin: 160, filters: [100, 100], filtersGap: 6, controls: 300, gap: 6 };

    it('fits when everything is exactly as wide as the toolbar', () => {
        expect(fitsOnOneRow({ ...base, available: 160 + 6 + 206 + 6 + 300 })).toBe(true);
    });

    it('wraps one pixel short', () => {
        expect(fitsOnOneRow({ ...base, available: 160 + 6 + 206 + 6 + 300 - 1 })).toBe(false);
    });
});
