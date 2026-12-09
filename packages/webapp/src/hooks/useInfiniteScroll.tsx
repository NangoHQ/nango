import { useEffect, useRef, useState } from 'react';

import { findScrollParent } from '@/utils/scroll';

interface UseInfiniteScrollArgs {
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => unknown;
    threshold?: number;
}

export function useInfiniteScroll({
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    threshold = 200
}: UseInfiniteScrollArgs): (node: HTMLDivElement | null) => void {
    // State, not useRef: a plain ref leaves the observer on a sentinel that has since remounted.
    const [node, setNode] = useState<HTMLDivElement | null>(null);

    // Keep the latest fetchNextPage callback in a ref so the observer effect doesn't tear down on every render.
    const fetchNextPageRef = useRef(fetchNextPage);
    useEffect(() => {
        fetchNextPageRef.current = fetchNextPage;
    }, [fetchNextPage]);

    useEffect(() => {
        if (!node || !hasNextPage || isFetchingNextPage) {
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    fetchNextPageRef.current();
                }
            },
            // With the viewport as root, the scroll container clips the margin and `threshold` does nothing.
            { root: findScrollParent(node), rootMargin: `0px 0px ${threshold}px 0px` }
        );

        observer.observe(node);
        return () => {
            observer.disconnect();
        };
    }, [node, hasNextPage, isFetchingNextPage, threshold]);

    return setNode;
}
