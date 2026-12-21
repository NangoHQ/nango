// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { returnToGettingStartedState } from '@/pages/GettingStarted/returnToGettingStarted';
import { useBreadcrumbs } from './useBreadcrumbs';

import type { BreadcrumbHandle, BreadcrumbItem } from './useBreadcrumbs';
import type { Root } from 'react-dom/client';

vi.mock('@/store', () => ({ useStore: (select: (state: { env: string }) => unknown) => select({ env: 'dev' }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let crumbs: BreadcrumbItem[] = [];
const Crumbs: React.FC = () => {
    crumbs = useBreadcrumbs();
    return null;
};

let root: Root | undefined;

function renderAt(pathname: string, state: unknown): BreadcrumbItem[] {
    crumbs = [];
    const router = createMemoryRouter(
        [
            {
                path: '/:env/catalog',
                handle: { breadcrumb: 'Catalog' } as BreadcrumbHandle,
                children: [
                    { index: true, element: <Crumbs /> },
                    { path: ':provider', element: <Crumbs />, handle: { breadcrumb: 'Gmail' } as BreadcrumbHandle }
                ]
            }
        ],
        { initialEntries: [{ pathname, state }] }
    );
    root = createRoot(document.createElement('div'));
    act(() => root?.render(<RouterProvider router={router} />));
    return crumbs;
}

afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
});

describe('useBreadcrumbs', () => {
    it('leads with Getting started and passes the marker on from a page opened from Getting Started', () => {
        expect(renderAt('/dev/catalog/google-mail', returnToGettingStartedState())).toEqual([
            { label: 'Getting started', path: '/dev/getting-started' },
            { label: 'Catalog', path: '/dev/catalog', state: returnToGettingStartedState() },
            { label: 'Gmail', path: '/dev/catalog/google-mail', state: returnToGettingStartedState() }
        ]);
    });

    it('shows only the route crumbs, with no state, otherwise', () => {
        expect(renderAt('/dev/catalog/google-mail', null)).toEqual([
            { label: 'Catalog', path: '/dev/catalog', state: undefined },
            { label: 'Gmail', path: '/dev/catalog/google-mail', state: undefined }
        ]);
    });
});
