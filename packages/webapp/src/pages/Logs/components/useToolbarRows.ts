import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { fitsOnOneRow } from '../toolbarFit';

const px = (value: string) => Number.parseFloat(value) || 0;
const width = (el: Element) => el.getBoundingClientRect().width;

// Sum each item's own width, never the toolbar's current layout: switching rows would flip the answer back.
export function useToolbarRows() {
    const toolbarRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLDivElement>(null);
    const filtersRef = useRef<HTMLDivElement>(null);
    const controlsRef = useRef<HTMLDivElement>(null);
    const [twoRows, setTwoRows] = useState(false);

    const measure = useCallback(() => {
        const toolbar = toolbarRef.current;
        const search = searchRef.current;
        const filters = filtersRef.current;
        const controls = controlsRef.current;
        if (!toolbar || !search || !filters || !controls) {
            return;
        }
        const fits = fitsOnOneRow({
            available: toolbar.clientWidth,
            searchMin: px(getComputedStyle(search).minWidth),
            filters: Array.from(filters.children, width),
            filtersGap: px(getComputedStyle(filters).columnGap),
            controls: width(controls),
            gap: px(getComputedStyle(toolbar).columnGap)
        });
        setTwoRows(!fits);
    }, []);

    useLayoutEffect(measure);

    useLayoutEffect(() => {
        const observer = new ResizeObserver(measure);
        for (const el of [toolbarRef.current, controlsRef.current, ...Array.from(filtersRef.current?.children ?? [])]) {
            if (el) {
                observer.observe(el);
            }
        }
        return () => observer.disconnect();
    });

    return { twoRows, toolbarRef, searchRef, filtersRef, controlsRef };
}
