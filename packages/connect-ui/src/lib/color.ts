export type Rgb = [number, number, number];

export const WHITE: Rgb = [255, 255, 255];
// Pure black: with any lighter dark, some mid-tone backgrounds fall below 4.5:1 against both options.
export const BLACK: Rgb = [0, 0, 0];

export const MIN_NON_TEXT_CONTRAST = 3;

function channelLuminance(value: number): number {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance([r, g, b]: Rgb): number {
    return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
    const la = relativeLuminance(a);
    const lb = relativeLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function pickTextColor(background: Rgb): Rgb {
    return contrastRatio(background, WHITE) >= contrastRatio(background, BLACK) ? WHITE : BLACK;
}

export function toHex([r, g, b]: Rgb): string {
    return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

export function parseCssColor(color: string): Rgb | undefined {
    if (!CSS.supports('color', color)) {
        return undefined;
    }
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!ctx) {
        return undefined;
    }
    // Canvas ignores values it can't paint (`inherit`, `var(--x)`), so a sentinel left in place means rejected.
    ctx.fillStyle = '#010203';
    ctx.fillStyle = color;
    if (ctx.fillStyle === '#010203') {
        return undefined;
    }
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    if (a !== 255) {
        return undefined;
    }
    return [r, g, b];
}
