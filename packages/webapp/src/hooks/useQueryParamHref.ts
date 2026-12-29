import { useOptimisticSearchParams } from 'nuqs/adapters/react-router/v6';
import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';

/** Builds a link to the current page with the given query params set, keeping the others. `null` removes a param. */
export function useQueryParamHref(): (params: Record<string, string | number | boolean | null>) => string {
    const { pathname } = useLocation();
    // Not useLocation's search: nuqs's shallow updates never reach React Router.
    const searchParams = useOptimisticSearchParams();
    return useCallback(
        (params: Record<string, string | number | boolean | null>) => {
            const next = new URLSearchParams(searchParams);
            for (const [key, value] of Object.entries(params)) {
                if (value === null) {
                    next.delete(key);
                } else {
                    next.set(key, String(value));
                }
            }
            return `${pathname}?${next.toString()}`;
        },
        [pathname, searchParams]
    );
}
