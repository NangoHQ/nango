// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { providersQueryKey } from '@/hooks/useProviders';
import { ProviderBreadcrumb } from './ProviderBreadcrumb';

import type { Root } from 'react-dom/client';

const providerQuery = vi.hoisted(() => ({ current: { data: undefined as { data: { displayName: string } } | undefined, isPending: true } }));

vi.mock('@/store', () => ({ useStore: (select: (state: { env: string }) => unknown) => select({ env: 'dev' }) }));
vi.mock('@/hooks/useProvider', () => ({ useProvider: () => providerQuery.current }));
vi.hoisted(() => vi.stubGlobal('_env', { apiUrl: 'http://localhost:3003', dashboardApiUrl: 'http://localhost:3003' }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;

function withCachedList(): QueryClient {
    const queryClient = new QueryClient();
    queryClient.setQueryData(providersQueryKey('dev'), { data: [{ name: 'airtable', displayName: 'Airtable' }] });
    return queryClient;
}

function render(queryClient: QueryClient): HTMLDivElement {
    const container = document.createElement('div');
    root = createRoot(container);
    act(() =>
        root?.render(
            <QueryClientProvider client={queryClient}>
                <ProviderBreadcrumb provider="airtable" />
            </QueryClientProvider>
        )
    );
    return container;
}

afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    providerQuery.current = { data: undefined, isPending: true };
});

describe('ProviderBreadcrumb', () => {
    it('shows the name from the cached catalog list while the provider loads', () => {
        expect(render(withCachedList()).textContent).toBe('Airtable');
    });

    it('prefers the loaded provider over the cached list', () => {
        providerQuery.current = { data: { data: { displayName: 'Airtable (loaded)' } }, isPending: false };

        expect(render(withCachedList()).textContent).toBe('Airtable (loaded)');
    });

    it('shows a skeleton when the page was opened directly', () => {
        const container = render(new QueryClient());

        expect(container.textContent).toBe('');
        expect(container.firstElementChild).not.toBeNull();
    });

    it('falls back to the provider id when the request failed and nothing is cached', () => {
        providerQuery.current = { data: undefined, isPending: false };

        expect(render(new QueryClient()).textContent).toBe('airtable');
    });
});
