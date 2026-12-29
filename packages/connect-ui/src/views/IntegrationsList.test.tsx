import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { APIError, getIntegrations, getProvider, NetworkError } from '@/lib/api';
import { reportFailure } from '@/lib/sentry';
import { useGlobal } from '@/lib/store';
import { expectAccessibleInBothThemes } from '@/test/a11y';
import { expectFocusRingsContrast, expectIconContrast, inBothThemes } from '@/test/contrast';
import { integrationsListResponse, providerResponse } from '@/test/fixtures';
import { renderApp } from '@/test/render';

import type * as ApiModule from '@/lib/api';
import type { ConnectSessionOutput } from '@nangohq/types';

// `getIntegrations` feeds the suspense query; `getProvider` is hit when a card is activated.
// Keep `APIError` real so the component's error handling keeps working.
vi.mock('@/lib/api', async (importActual) => {
    const actual = await importActual<typeof ApiModule>();
    return { ...actual, getIntegrations: vi.fn(), getProvider: vi.fn() };
});
vi.mock('@/lib/sentry', () => ({ reportFailure: vi.fn() }));

const TITLE = 'Choose an app to connect';

describe('IntegrationsList', () => {
    beforeEach(() => {
        vi.mocked(getIntegrations).mockResolvedValue(integrationsListResponse);
        vi.mocked(getProvider).mockResolvedValue(providerResponse);
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it('resolves a theme itself, since no request on this route brings one', async () => {
        await renderApp({ route: '/integrations', seedStore: { theme: null } });

        await expect.element(page.getByRole('heading', { name: TITLE })).toBeInTheDocument();
        expect(useGlobal.getState().theme).toBe('system');
    });

    it('has no accessibility violations in light or dark mode', async () => {
        const { container } = await renderApp({ route: '/integrations' });
        await expect.element(page.getByRole('heading', { name: TITLE })).toBeInTheDocument();

        await expectAccessibleInBothThemes(container);
    });

    it('meets 3:1 non-text contrast for focus rings in light and dark mode', async () => {
        await renderApp({ route: '/integrations' });
        await expect.element(page.getByRole('heading', { name: TITLE })).toBeInTheDocument();
        const dialog = page.getByRole('dialog').element();

        await inBothThemes(async (theme) => {
            await expectFocusRingsContrast(dialog, theme);
        });
    });

    it('integration cards are operable by keyboard (Enter activates)', async () => {
        await renderApp({ route: '/integrations' });
        await expect.element(page.getByRole('heading', { name: TITLE })).toBeInTheDocument();

        const card = page.getByRole('button', { name: /github/i });
        card.element().focus();
        await expect.element(card).toHaveFocus();

        await userEvent.keyboard('{Enter}');

        // Activating the card must fetch the provider and move toward the auth flow.
        await vi.waitFor(() => {
            expect(getProvider).toHaveBeenCalledWith({ provider: 'github' });
        });
    });

    it('shows how each app is connected under its name', async () => {
        await renderApp({ route: '/integrations' });
        await expect.element(page.getByRole('heading', { name: TITLE })).toBeInTheDocument();

        await expect.element(page.getByRole('button', { name: /github/i }).getByText('OAuth')).toBeInTheDocument();
        await expect.element(page.getByRole('button', { name: /slack/i }).getByText('API key')).toBeInTheDocument();
    });

    it('filters the list by name as the user types', async () => {
        await renderApp({ route: '/integrations' });
        await expect.element(page.getByRole('heading', { name: TITLE })).toBeInTheDocument();

        await userEvent.type(page.getByRole('searchbox', { name: 'Search apps' }), 'sla');

        await expect.element(page.getByRole('button', { name: /slack/i })).toBeInTheDocument();
        expect(page.getByRole('button', { name: /github/i }).query()).toBeNull();
    });

    it('says so when no app matches the search', async () => {
        await renderApp({ route: '/integrations' });
        await expect.element(page.getByRole('heading', { name: TITLE })).toBeInTheDocument();

        await userEvent.type(page.getByRole('searchbox', { name: 'Search apps' }), 'zzz');

        await expect.element(page.getByText('No apps match "zzz"')).toBeInTheDocument();
        await expect.element(page.getByText('Check the spelling, or clear the search to see every app.')).toBeInTheDocument();
    });

    it('keeps the search field full height when the list scrolls', async () => {
        const many = Array.from({ length: 30 }, (_, i) => ({
            ...integrationsListResponse.data[i % integrationsListResponse.data.length],
            unique_key: `app-${i}`,
            display_name: `App ${i}`
        }));
        vi.mocked(getIntegrations).mockResolvedValue({ data: many } as typeof integrationsListResponse);
        await renderApp({ route: '/integrations' });
        await expect.element(page.getByRole('heading', { name: TITLE })).toBeInTheDocument();

        const group = page.getByRole('searchbox', { name: 'Search apps' }).element().closest('[data-slot=input-group]');
        expect(group?.getBoundingClientRect().height).toBe(32);
    });

    it('shows the expired screen when the session is no longer valid', async () => {
        vi.mocked(getIntegrations).mockRejectedValue(new APIError({ res: new Response(null, { status: 401 }), json: undefined }));
        await renderApp({ route: '/integrations' });

        await expect.element(page.getByRole('heading', { name: 'This link has expired' })).toBeInTheDocument();
        expect(page.getByRole('button', { name: 'Try again' }).query()).toBeNull();
    });

    it('offers Try again for an error a retry may not fix, so the description always has a button to match', async () => {
        vi.mocked(getIntegrations).mockRejectedValue(new APIError({ res: new Response(null, { status: 403 }), json: undefined }));
        await renderApp({ route: '/integrations' });

        await expect.element(page.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
        await expect.element(page.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('loads the list again from the error screen', async () => {
        vi.mocked(getIntegrations).mockRejectedValueOnce(new NetworkError(new TypeError('Failed to fetch')));
        await renderApp({ route: '/integrations' });
        await expect.element(page.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();

        await userEvent.click(page.getByRole('button', { name: 'Try again' }));

        await expect.element(page.getByRole('heading', { name: TITLE })).toBeInTheDocument();
    });

    it('shows the empty state when the environment has no integrations', async () => {
        vi.mocked(getIntegrations).mockResolvedValue({ data: [] });
        const { container } = await renderApp({ route: '/integrations' });

        await expect.element(page.getByRole('heading', { name: 'No apps to connect' })).toBeInTheDocument();
        await expectAccessibleInBothThemes(container);
        await inBothThemes((theme) => expectIconContrast([...container.querySelectorAll('svg.lucide-inbox')], `${theme} empty-state icon`));
    });

    it('centres the empty state in the whole dialog, not below the Close button', async () => {
        vi.mocked(getIntegrations).mockResolvedValue({ data: [] });
        await renderApp({ route: '/integrations', seedStore: { isAuthLink: false } });
        const heading = page.getByRole('heading', { name: 'No apps to connect' });
        await expect.element(heading).toBeInTheDocument();
        await expect.element(page.getByRole('button', { name: 'Close' })).toBeInTheDocument();

        const dialog = page.getByRole('dialog').element().getBoundingClientRect();
        const group = heading.element().parentElement?.parentElement;
        if (!group) {
            throw new Error('Empty state has no tile-and-title group');
        }
        const content = group.getBoundingClientRect();
        expect(Math.abs(content.top + content.height / 2 - (dialog.top + dialog.height / 2))).toBeLessThan(2);
    });

    it('traps keyboard focus within the dialog (cannot Tab out to the page)', async () => {
        await renderApp({ route: '/integrations' });
        await expect.element(page.getByRole('heading', { name: TITLE })).toBeInTheDocument();

        // Real browser Tab (Playwright) so a focus-trap handler is actually honored. Tab more
        // times than there are focusable controls — a trapped dialog keeps focus on an element
        // inside the dialog at every step (not just off <body>).
        const dialog = document.querySelector('[role="dialog"]');
        for (let i = 0; i < 8; i++) {
            await userEvent.tab();
            expect(dialog?.contains(document.activeElement)).toBe(true);
        }
    });

    it('shows the error screen and reports the load error itself', async () => {
        const error = new Error('boom');
        vi.mocked(getIntegrations).mockRejectedValue(error);

        await renderApp({ route: '/integrations' });

        await expect.element(page.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
        expect(reportFailure).toHaveBeenCalledTimes(1);
        expect(reportFailure).toHaveBeenCalledWith(error);
    });

    it('shows the error screen when the only integration fails to load its provider', async () => {
        const error = new TypeError('Load failed');
        vi.mocked(getIntegrations).mockResolvedValue({ data: integrationsListResponse.data.slice(0, 1) });
        vi.mocked(getProvider).mockRejectedValue(error);

        await renderApp({
            route: '/integrations',
            seedStore: { session: { allowed_integrations: ['github'] } as unknown as ConnectSessionOutput }
        });

        await expect.element(page.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
        expect(reportFailure).toHaveBeenCalledWith(error);
    });

    it('fetches the only integration again from the error screen', async () => {
        vi.mocked(getIntegrations).mockResolvedValue({ data: integrationsListResponse.data.slice(0, 1) });
        vi.mocked(getProvider).mockRejectedValueOnce(new TypeError('Load failed'));

        await renderApp({
            route: '/integrations',
            seedStore: { session: { allowed_integrations: ['github'] } as unknown as ConnectSessionOutput }
        });
        await expect.element(page.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();

        await userEvent.click(page.getByRole('button', { name: 'Try again' }));

        await vi.waitFor(() => {
            expect(getProvider).toHaveBeenCalledTimes(2);
            expect(useGlobal.getState().provider).toEqual(providerResponse.data);
        });
    });
});
