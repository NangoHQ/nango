import { useMatches, useSearchParams } from 'react-router-dom';

import { useForwardGettingStarted } from '@/pages/GettingStarted/returnToGettingStarted';
import { useStore } from '@/store';

export interface BreadcrumbHandle {
    breadcrumb?: string | ((params: Record<string, string | undefined>, searchParams: URLSearchParams) => React.ReactNode);
}

export interface BreadcrumbItem {
    label: React.ReactNode;
    path: string;
    state?: unknown;
}

export function useBreadcrumbs(): BreadcrumbItem[] {
    const matches = useMatches();
    const [searchParams] = useSearchParams();
    const forwardGettingStarted = useForwardGettingStarted();
    const env = useStore((state) => state.env);

    const breadcrumbs: BreadcrumbItem[] = [];
    if (forwardGettingStarted) {
        breadcrumbs.push({ label: 'Getting started', path: `/${env}/getting-started` });
    }

    matches.forEach((match) => {
        const handle = match.handle as BreadcrumbHandle | undefined;
        if (!handle?.breadcrumb) {
            return;
        }

        let breadcrumb: React.ReactNode;

        if (typeof handle.breadcrumb === 'string') {
            breadcrumb = handle.breadcrumb;
        } else if (typeof handle.breadcrumb === 'function') {
            breadcrumb = handle.breadcrumb(match.params as Record<string, string | undefined>, searchParams);
        }

        if (!breadcrumb) {
            return;
        }

        // Use the pathname from the match (it's already the full path)
        const path = match.pathname || '/';

        breadcrumbs.push({
            label: breadcrumb,
            path,
            state: forwardGettingStarted
        });
    });

    return breadcrumbs;
}
