import { useEffect, useLayoutEffect, useState } from 'react';

import { contrastRatio, MIN_NON_TEXT_CONTRAST, parseCssColor, pickTextColor, toHex, WHITE } from './color';
import { useGlobal } from './store';

import type { Rgb } from './color';
import type { ConnectUIThemeSettings, Theme } from '@nangohq/types';

const THEME_TIMEOUT_MS = 3000;

export function isValidTheme(theme: string): theme is Theme {
    return ['light', 'dark', 'system'].includes(theme);
}

export function useAppliedTheme(): { appliedTheme: 'light' | 'dark'; isPending: boolean } {
    const theme = useGlobal((state) => state.theme);
    const settings = useGlobal((state) => state.settings);
    const systemTheme = useSystemTheme();

    const appliedTheme = !theme || theme === 'system' ? systemTheme : theme;

    useEffect(() => {
        if (theme) {
            return;
        }
        const timeout = setTimeout(() => useGlobal.getState().setTheme('system'), THEME_TIMEOUT_MS);
        return () => clearTimeout(timeout);
    }, [theme]);

    useLayoutEffect(() => {
        document.documentElement.dataset['theme'] = appliedTheme;
        if (settings) {
            setColors(settings.theme, appliedTheme);
        }
    }, [appliedTheme, settings]);

    return { appliedTheme, isPending: !theme };
}

function useSystemTheme(): 'light' | 'dark' {
    const [systemTheme, setSystemTheme] = useState(getSystemTheme);

    useEffect(() => {
        const query = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = (event: MediaQueryListEvent) => setSystemTheme(event.matches ? 'dark' : 'light');
        query.addEventListener('change', onChange);
        return () => query.removeEventListener('change', onChange);
    }, []);

    return systemTheme;
}

function getSystemTheme(): 'light' | 'dark' {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function setColors(theme: ConnectUIThemeSettings, appliedTheme: 'light' | 'dark'): void {
    const root = document.documentElement;
    const primary = theme[appliedTheme].primary;
    const rgb = primary ? parseCssColor(primary) : undefined;

    if (!rgb) {
        delete root.dataset['customerPrimary'];
        delete root.dataset['customerFocusRing'];
        root.style.removeProperty('--customer-primary');
        root.style.removeProperty('--customer-on-primary');
        return;
    }

    root.dataset['customerPrimary'] = '';
    root.style.setProperty('--customer-primary', toHex(rgb));
    root.style.setProperty('--customer-on-primary', toHex(pickTextColor(rgb)));

    if (focusRingNeighbours(appliedTheme).every((neighbour) => contrastRatio(rgb, neighbour) >= MIN_NON_TEXT_CONTRAST)) {
        root.dataset['customerFocusRing'] = '';
    } else {
        delete root.dataset['customerFocusRing'];
    }
}

// The ring sits between the gap inside it and the panel outside it, and must contrast with both.
function focusRingNeighbours(appliedTheme: 'light' | 'dark'): Rgb[] {
    const styles = getComputedStyle(document.documentElement);
    const gapToken = appliedTheme === 'dark' ? '--ds-color-neutral-975' : '--ds-color-neutral-50';
    return [gapToken, '--surface-panel'].map((token) => parseCssColor(styles.getPropertyValue(token).trim()) ?? WHITE);
}
