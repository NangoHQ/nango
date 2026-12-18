export interface ToolbarWidths {
    available: number;
    searchMin: number;
    filters: number[];
    filtersGap: number;
    controls: number;
    gap: number;
    slack: number;
}

// Keep it wider than the Live button, which hides while searching, or typing flips the rows.
export const RETURN_TO_ONE_ROW_SLACK = 80;

export function rowWidth(items: number[], gap: number): number {
    const visible = items.filter((width) => width > 0);
    if (visible.length === 0) {
        return 0;
    }
    return visible.reduce((sum, width) => sum + width, 0) + gap * (visible.length - 1);
}

export function fitsOnOneRow({ available, searchMin, filters, filtersGap, controls, gap, slack }: ToolbarWidths): boolean {
    return searchMin + gap + rowWidth(filters, filtersGap) + gap + controls + slack <= available;
}
