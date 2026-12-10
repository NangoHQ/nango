import { expect } from 'vitest';
import { userEvent } from 'vitest/browser';

import { contrastRatio, MIN_NON_TEXT_CONTRAST, toHex } from '@/lib/color';

import type { Rgb } from '@/lib/color';

const COLOR_PATTERN = /(?:rgba?|hsla?|oklab|oklch|lab|lch|color)\([^)]*\)|#[0-9a-f]{3,8}\b/gi;

function paint(layers: string[]): Rgb {
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!ctx) {
        throw new Error('no 2d canvas context');
    }
    for (const layer of layers) {
        ctx.fillStyle = layer;
        ctx.fillRect(0, 0, 1, 1);
    }
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b];
}

function isTransparent(color: string): boolean {
    return color === 'transparent' || /^rgba\(.*,\s*0\)$/.test(color);
}

function backgroundLayers(element: Element): string[] {
    const layers: string[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
        const color = getComputedStyle(node).backgroundColor;
        if (!isTransparent(color)) {
            layers.unshift(color);
            if (!color.startsWith('rgba') && !color.includes('/')) {
                break;
            }
        }
    }
    return ['#ffffff', ...layers];
}

export function backgroundBehind(element: Element): Rgb {
    return paint(backgroundLayers(element.parentElement ?? element));
}

export function colorOver(color: string, element: Element): Rgb {
    return paint([...backgroundLayers(element.parentElement ?? element), color]);
}

function describeElement(element: Element): string {
    const name = element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 30) ?? '';
    return `<${element.tagName.toLowerCase()}> "${name}"`;
}

// Shadow colours top layer first, so the gap comes before the ring. A wrapper group paints the ring for its input.
function focusIndicator(focused: HTMLElement): { element: Element; colors: string[] } {
    const group = focused.dataset['slot'] === 'input-group-control' ? focused.closest('[data-slot="input-group"]') : null;
    const element = group ?? focused;
    const style = getComputedStyle(element);
    if (style.boxShadow && style.boxShadow !== 'none') {
        const colors = [...style.boxShadow.matchAll(COLOR_PATTERN)].map(([color]) => color);
        return { element, colors: colors.filter((color, i) => colors.indexOf(color) === i) };
    }
    if (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) {
        return { element, colors: [style.outlineColor] };
    }
    return { element, colors: [] };
}

function checkFocusRing(focused: HTMLElement): string[] {
    const { element, colors } = focusIndicator(focused);
    if (colors.length === 0) {
        return [`${describeElement(focused)}: no visible focus indicator`];
    }
    const ring = colorOver(colors[colors.length - 1], element);
    const neighbours: [string, Rgb][] = [['background', backgroundBehind(element)]];
    if (colors.length > 1) {
        neighbours.push(['gap', colorOver(colors[colors.length - 2], element)]);
    }
    return neighbours.flatMap(([name, neighbour]) => {
        const ratio = contrastRatio(ring, neighbour);
        if (ratio >= MIN_NON_TEXT_CONTRAST) {
            return [];
        }
        return [`${describeElement(focused)}: ring ${toHex(ring)} vs ${name} ${toHex(neighbour)} = ${ratio.toFixed(2)}:1`];
    });
}

export async function expectFocusRingsContrast(scope: Element, label: string): Promise<void> {
    const visited = new Set<Element>();
    const failures: string[] = [];
    for (let i = 0; i < 50; i++) {
        await userEvent.tab();
        const focused = document.activeElement;
        if (!(focused instanceof HTMLElement) || !scope.contains(focused) || visited.has(focused)) {
            break;
        }
        visited.add(focused);
        if (focused.tabIndex >= 0) {
            failures.push(...checkFocusRing(focused));
        }
    }
    expect([...visited].filter((element) => (element as HTMLElement).tabIndex >= 0).length, `${label}: no focusable controls reached`).toBeGreaterThan(0);
    expect(failures, `focus ring contrast (${label})`).toEqual([]);
}

export function expectIconContrast(elements: Element[], label: string): void {
    expect(elements.length, `${label}: no elements found`).toBeGreaterThan(0);
    const failures: string[] = [];
    for (const element of elements) {
        const behind = backgroundBehind(element);
        const foreground = colorOver(getComputedStyle(element).color, element);
        const ratio = contrastRatio(foreground, behind);
        if (ratio < MIN_NON_TEXT_CONTRAST) {
            failures.push(`${describeElement(element)}: ${toHex(foreground)} vs ${toHex(behind)} = ${ratio.toFixed(2)}:1`);
        }
    }
    expect(failures, `non-text contrast (${label})`).toEqual([]);
}

export async function inBothThemes(check: (theme: 'light' | 'dark') => void | Promise<void>): Promise<void> {
    try {
        for (const theme of ['light', 'dark'] as const) {
            document.documentElement.dataset['theme'] = theme;
            await check(theme);
        }
    } finally {
        delete document.documentElement.dataset['theme'];
    }
}
