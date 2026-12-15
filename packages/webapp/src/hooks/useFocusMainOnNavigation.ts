import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

export const MAIN_CONTENT_ID = 'main-content';

export function focusMainContent({ scroll = false }: { scroll?: boolean } = {}) {
    const main = document.getElementById(MAIN_CONTENT_ID);
    if (!main) {
        return;
    }
    const heading = main.querySelector('h1');
    if (heading && !heading.hasAttribute('tabindex')) {
        heading.setAttribute('tabindex', '-1');
    }
    (heading ?? main).focus({ preventScroll: !scroll });
}

export function useFocusMainOnNavigation() {
    const { pathname } = useLocation();
    const previousPathname = useRef(pathname);

    useEffect(() => {
        if (previousPathname.current === pathname) {
            return;
        }
        previousPathname.current = pathname;

        const main = document.getElementById(MAIN_CONTENT_ID);
        const active = document.activeElement;
        // A tab or link inside the page that changed the path keeps its focus.
        if (main && active && active !== document.body && main.contains(active)) {
            return;
        }
        focusMainContent();
        return focusHeadingOnceRendered();
    }, [pathname]);
}

const HEADING_WAIT_MS = 10_000;

function focusHeadingOnceRendered(): (() => void) | undefined {
    if (document.activeElement?.tagName === 'H1') {
        return undefined;
    }

    const observer = new MutationObserver(() => {
        const main = document.getElementById(MAIN_CONTENT_ID);
        if (!main?.querySelector('h1')) {
            return;
        }
        stop();
        const active = document.activeElement;
        if (active === main || active === document.body) {
            focusMainContent();
        }
    });
    const timeout = window.setTimeout(() => stop(), HEADING_WAIT_MS);
    function stop() {
        observer.disconnect();
        window.clearTimeout(timeout);
    }

    observer.observe(document.body, { childList: true, subtree: true });
    return stop;
}
