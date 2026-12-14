import { useOptimisticSearchParams } from 'nuqs/adapters/react-router/v6';
import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';

export function useQueryParamHref(): (params: Record<string, string>) => string {
    const { pathname } = useLocation();
    // Not useLocation's search: nuqs's shallow updates never reach React Router.
    const searchParams = useOptimisticSearchParams();
    return useCallback(
        (params: Record<string, string>) => {
            const next = new URLSearchParams(searchParams);
            for (const [key, value] of Object.entries(params)) {
                next.set(key, value);
            }
            return `${pathname}?${next.toString()}`;
        },
        [pathname, searchParams]
    );
}
