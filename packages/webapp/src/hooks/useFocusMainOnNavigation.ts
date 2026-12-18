import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

export const MAIN_CONTENT_ID = 'main-content';

export function focusMainContent({ scroll = false }: { scroll?: boolean } = {}) {
    const main = document.getElementById(MAIN_CONTENT_ID);
    const heading = findPageHeading(main);
    if (heading && !heading.hasAttribute('tabindex')) {
        heading.setAttribute('tabindex', '-1');
    }
    (heading ?? main)?.focus({ preventScroll: !scroll });
}

// Pages outside `DashboardLayout` have no main region, so their heading is searched for in the whole page.
function findPageHeading(main: HTMLElement | null): HTMLElement | null {
    return (main ?? document.body).querySelector('h1');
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

function focusHeadingOnceRendered(): () => void {
    const observer = new MutationObserver(() => {
        const main = document.getElementById(MAIN_CONTENT_ID);
        const active = document.activeElement;
        const isFocusLost = !active || active === document.body || active === main;
        if (!isFocusLost) {
            // A loading heading can still be swapped for the loaded one, which drops focus to the body.
            if (active.tagName !== 'H1') {
                stop();
            }
            return;
        }
        if (findPageHeading(main)) {
            stop();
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
