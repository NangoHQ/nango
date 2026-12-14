import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';

export function useQueryParamHref(): (params: Record<string, string>) => string {
    const { pathname, search } = useLocation();
    return useCallback(
        (params: Record<string, string>) => {
            const next = new URLSearchParams(search);
            for (const [key, value] of Object.entries(params)) {
                next.set(key, value);
            }
            return `${pathname}?${next.toString()}`;
        },
        [pathname, search]
    );
}
