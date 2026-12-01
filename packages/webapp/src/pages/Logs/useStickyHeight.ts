import { useLayoutEffect, useRef } from 'react';

export type StickyHeightVar = '--panel-header-height' | '--logs-toolbar-height' | '--logs-columns-height';

// Set on the parent, not the element, so the sticky layers after it can read it.
export function useStickyHeight<T extends HTMLElement>(name: StickyHeightVar) {
    const ref = useRef<T>(null);

    useLayoutEffect(() => {
        const el = ref.current;
        const parent = el?.parentElement;
        if (!el || !parent) {
            return;
        }
        const publish = () => parent.style.setProperty(name, `${el.offsetHeight}px`);
        publish();
        const observer = new ResizeObserver(publish);
        observer.observe(el, { box: 'border-box' });
        return () => {
            observer.disconnect();
            parent.style.removeProperty(name);
        };
    }, [name]);

    return ref;
}
