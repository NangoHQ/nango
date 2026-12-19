import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { Button } from '@nangohq/design-system';

import { Layout } from '@/components/Layout';
import { triggerClose } from '@/lib/events';
import { I18nProvider } from '@/lib/i18n';
import { useGlobal } from '@/lib/store';
import { expectAccessibleInBothThemes } from '@/test/a11y';
import { expectFocusRingsContrast } from '@/test/contrast';

import type * as EventsModule from '@/lib/events';
import type { ConnectUISettings, Theme } from '@nangohq/types';

vi.mock('@/lib/events', async (importActual) => {
    const actual = await importActual<typeof EventsModule>();
    return { ...actual, triggerClose: vi.fn() };
});

function settingsFixture(overrides?: Partial<ConnectUISettings>): ConnectUISettings {
    return {
        defaultTheme: 'light',
        showWatermark: false,
        theme: { light: { primary: '#ff0090' }, dark: { primary: '#ffcc00' } },
        ...overrides
    };
}

async function renderLayout(seed: { theme: Theme | null; settings?: ConnectUISettings }, view: React.FC = () => <p>Routed view</p>): Promise<HTMLElement> {
    useGlobal.setState({ isEmbedded: false, isAuthLink: false, settings: null, ...seed });

    const rootRoute = createRootRoute({ component: Layout });
    const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: view });
    const router = createRouter({ routeTree: rootRoute.addChildren([indexRoute]), history: createMemoryHistory({ initialEntries: ['/'] }) });

    const { container } = await render(
        <I18nProvider defaultLanguage="en">
            <RouterProvider router={router} />
        </I18nProvider>
    );
    return container;
}

function dialog(): HTMLElement {
    const element = document.querySelector<HTMLElement>('#connect-ui-dialog');
    if (!element) {
        throw new Error('dialog not rendered');
    }
    return element;
}

function backdrop(): HTMLElement {
    const element = dialog().parentElement;
    if (!element) {
        throw new Error('backdrop not rendered');
    }
    return element;
}

describe('Layout', () => {
    afterEach(() => {
        useGlobal.setState({ theme: null, settings: null });
        vi.mocked(triggerClose).mockClear();
    });

    it('leaves the dialog unpainted while the theme is unknown', async () => {
        const container = await renderLayout({ theme: null });

        await expect.element(page.getByRole('dialog')).toBeInTheDocument();
        expect(getComputedStyle(dialog()).opacity).toBe('0');
        // The backdrop is exempt from the gate: only the dialog waits for the configured theme.
        expect(getComputedStyle(backdrop()).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
        // The focus trap would otherwise drop keyboard and screen reader users into an invisible dialog.
        expect(dialog().contains(document.activeElement)).toBe(false);
        await expectAccessibleInBothThemes(container);
    });

    it('ignores a backdrop click while the dialog is unpainted', async () => {
        await renderLayout({ theme: null });

        await expect.element(page.getByRole('dialog')).toBeInTheDocument();
        backdrop().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

        expect(triggerClose).not.toHaveBeenCalled();
    });

    it('closes on a backdrop click once the dialog is painted', async () => {
        await renderLayout({ theme: 'light', settings: settingsFixture() });

        await expect.element(page.getByRole('dialog')).toBeInTheDocument();
        backdrop().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

        expect(triggerClose).toHaveBeenCalled();
    });

    it('keeps the routed view mounted while the theme is unknown', async () => {
        await renderLayout({ theme: null });

        await expect.element(page.getByText('Routed view')).toBeInTheDocument();
    });

    it('paints the dialog once the theme is known', async () => {
        await renderLayout({ theme: 'light', settings: settingsFixture() });

        await expect.element(page.getByRole('dialog')).toBeInTheDocument();
        expect(getComputedStyle(dialog()).opacity).toBe('1');
        expect(document.documentElement.dataset['theme']).toBe('light');
        await vi.waitFor(() => expect(document.querySelector('#connect-ui-dialog')?.contains(document.activeElement)).toBe(true));
    });

    it('applies the configured dark theme to the document', async () => {
        await renderLayout({ theme: 'dark', settings: settingsFixture({ defaultTheme: 'dark' }) });

        await expect.element(page.getByRole('dialog')).toBeInTheDocument();
        expect(document.documentElement.dataset['theme']).toBe('dark');
    });

    it('applies the configured primary color for the applied theme', async () => {
        await renderLayout({ theme: 'light', settings: settingsFixture() });

        await expect.element(page.getByRole('dialog')).toBeInTheDocument();
        const root = document.documentElement;
        expect(root.dataset['customerPrimary']).toBe('');
        expect(root.style.getPropertyValue('--customer-primary')).toBe('#ff0090');
        expect(getComputedStyle(root).getPropertyValue('--interactive-primary').trim()).toBe('#ff0090');
    });

    it('picks dark button text for a light customer color', async () => {
        await renderLayout({ theme: 'dark', settings: settingsFixture({ defaultTheme: 'dark' }) });

        await expect.element(page.getByRole('dialog')).toBeInTheDocument();
        expect(document.documentElement.style.getPropertyValue('--customer-on-primary')).toBe('#000000');
    });

    it('falls back to the Nango colors without a customer color', async () => {
        await renderLayout({ theme: 'light', settings: settingsFixture({ theme: { light: { primary: '' }, dark: { primary: '' } } }) });

        await expect.element(page.getByRole('dialog')).toBeInTheDocument();
        expect(document.documentElement.dataset['customerPrimary']).toBeUndefined();
        expect(getComputedStyle(document.documentElement).getPropertyValue('--interactive-primary').trim()).toBe('#007ca0');
    });

    it.each(['transparent', 'rgba(255, 0, 144, 0.5)', 'inherit', 'var(--x)'])('falls back to the Nango colors for %s', async (primary) => {
        await renderLayout({ theme: 'light', settings: settingsFixture({ theme: { light: { primary }, dark: { primary } } }) });

        await expect.element(page.getByRole('dialog')).toBeInTheDocument();
        expect(document.documentElement.dataset['customerPrimary']).toBeUndefined();
    });

    describe('focus ring with a customer color', () => {
        const ControlView: React.FC = () => <Button variant="primary">Connect</Button>;

        function focusRing(): string {
            return getComputedStyle(document.documentElement).getPropertyValue('--focus-ring-default').trim();
        }

        it('keeps a dark brand color as the ring in light mode', async () => {
            await renderLayout(
                { theme: 'light', settings: settingsFixture({ theme: { light: { primary: '#5b21b6' }, dark: { primary: '#5b21b6' } } }) },
                ControlView
            );

            await expect.element(page.getByRole('dialog')).toBeInTheDocument();
            expect(document.documentElement.dataset['customerFocusRing']).toBe('');
            expect(focusRing()).toBe('#5b21b6');
            await expectFocusRingsContrast(dialog(), 'light, #5b21b6');
        });

        it('falls back to the default ring for a pale color in light mode', async () => {
            await renderLayout(
                { theme: 'light', settings: settingsFixture({ theme: { light: { primary: '#ffff66' }, dark: { primary: '#ffff66' } } }) },
                ControlView
            );

            await expect.element(page.getByRole('dialog')).toBeInTheDocument();
            expect(document.documentElement.dataset['customerFocusRing']).toBeUndefined();
            expect(focusRing()).toBe('#0089b0');
            expect(getComputedStyle(document.documentElement).getPropertyValue('--interactive-primary').trim()).toBe('#ffff66');
            await expectFocusRingsContrast(dialog(), 'light, #ffff66');
        });

        it('falls back to the default ring for a near-black color in dark mode', async () => {
            await renderLayout(
                {
                    theme: 'dark',
                    settings: settingsFixture({ defaultTheme: 'dark', theme: { light: { primary: '#1e1b4b' }, dark: { primary: '#1e1b4b' } } })
                },
                ControlView
            );

            await expect.element(page.getByRole('dialog')).toBeInTheDocument();
            expect(document.documentElement.dataset['customerFocusRing']).toBeUndefined();
            expect(focusRing()).toBe('#00b2e3');
            await expectFocusRingsContrast(dialog(), 'dark, #1e1b4b');
        });

        it('keeps a bright brand color as the ring in dark mode', async () => {
            await renderLayout({ theme: 'dark', settings: settingsFixture({ defaultTheme: 'dark' }) }, ControlView);

            await expect.element(page.getByRole('dialog')).toBeInTheDocument();
            expect(document.documentElement.dataset['customerFocusRing']).toBe('');
            expect(focusRing()).toBe('#ffcc00');
            await expectFocusRingsContrast(dialog(), 'dark, #ffcc00');
        });
    });

    it('hides the watermark when the settings disable it', async () => {
        await renderLayout({ theme: 'light', settings: settingsFixture({ showWatermark: false }) });

        await expect.element(page.getByRole('dialog')).toBeInTheDocument();
        expect(page.getByRole('link', { name: /secured by/i }).query()).toBeNull();
    });

    it('shows the watermark only when the settings enable it', async () => {
        await renderLayout({ theme: 'light', settings: settingsFixture({ showWatermark: true }) });

        await expect.element(page.getByRole('link', { name: /secured by/i })).toBeInTheDocument();
    });
});
