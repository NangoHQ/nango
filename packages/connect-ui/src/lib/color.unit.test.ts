import { describe, expect, it } from 'vitest';

import { BLACK, contrastRatio, pickTextColor, toHex, WHITE } from './color';

import type { Rgb } from './color';

describe('contrastRatio', () => {
    it('is 21 for black on white', () => {
        expect(contrastRatio(BLACK, WHITE)).toBeCloseTo(21, 5);
    });

    it('is symmetric', () => {
        expect(contrastRatio([0, 124, 160], WHITE)).toBeCloseTo(contrastRatio(WHITE, [0, 124, 160]), 10);
    });
});

describe('pickTextColor', () => {
    const cases: [string, Rgb, Rgb][] = [
        ['Nango primary', [0, 124, 160], WHITE],
        ['near black', [17, 17, 17], WHITE],
        ['pale yellow', [253, 224, 71], BLACK],
        ['white', [255, 255, 255], BLACK],
        ['mid grey', [150, 150, 150], BLACK]
    ];

    it.each(cases)('%s', (_name, background, expected) => {
        expect(pickTextColor(background)).toEqual(expected);
    });

    it('passes WCAG AA (4.5:1) on every color', () => {
        for (let r = 0; r <= 255; r += 15) {
            for (let g = 0; g <= 255; g += 15) {
                for (let b = 0; b <= 255; b += 15) {
                    const bg: Rgb = [r, g, b];
                    expect(contrastRatio(bg, pickTextColor(bg))).toBeGreaterThanOrEqual(4.5);
                }
            }
        }
    });
});

describe('toHex', () => {
    it('pads channels', () => {
        expect(toHex([0, 10, 255])).toBe('#000aff');
    });
});
