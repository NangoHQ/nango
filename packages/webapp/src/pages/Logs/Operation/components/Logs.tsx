import { useInfiniteQuery } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { CircleAlert, RotateCcw, Search, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDebounce, useInterval } from 'react-use';

import {
    Button,
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput,
    SegmentedControl,
    SegmentedControlItem,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    TableSortButton
} from '@nangohq/design-system';

import { EmptyState } from '@/components/ui/EmptyState';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { Skeleton } from '@/components/ui/Skeleton';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { usePageVisible } from '@/hooks/usePageVisible';
import { useStore } from '@/store';
import { APIError, apiFetch } from '@/utils/api';
import { findScrollParent } from '@/utils/scroll';
import { formatQuantity } from '@/utils/utils';
import { useStickyHeight } from '../../useStickyHeight';
import { LogRow } from './LogRow';

import type { LogLevel, MessageRow, OperationRow, SearchMessages } from '@nangohq/types';

const PAGE_SIZE = 50;
const ROW_HEIGHT_PX = 33;
// Tracks include the cells' side padding: 92/64/fill/54 of content.
const LOG_COLUMNS = '108px 72px minmax(0,1fr) 70px';

type Order = NonNullable<SearchMessages['Body']['order']>;
type LevelFilter = 'all' | LogLevel;
const levelOptions: { value: LevelFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'error', label: 'Error' },
    { value: 'warn', label: 'Warn' },
    { value: 'info', label: 'Info' },
    { value: 'debug', label: 'Debug' }
];

function levelCount(counts: Record<LogLevel, number>, level: LevelFilter): number {
    if (level === 'all') {
        return counts.debug + counts.info + counts.warn + counts.error;
    }
    return counts[level];
}

function useScrollParent(listRef: React.RefObject<HTMLElement | null>) {
    const [scrollParent, setScrollParent] = useState<HTMLElement | null>(null);
    const [offsetTop, setOffsetTop] = useState(0);

    useLayoutEffect(() => {
        const list = listRef.current;
        const parent = list ? findScrollParent(list) : null;
        setScrollParent(parent);
        if (!list || !parent) {
            return;
        }
        const measure = () => setOffsetTop(list.getBoundingClientRect().top - parent.getBoundingClientRect().top + parent.scrollTop);
        measure();
        // Content above the list (the payload) can grow and push the list down.
        const observer = new ResizeObserver(measure);
        for (const child of Array.from(parent.children)) {
            observer.observe(child);
        }
        return () => observer.disconnect();
    }, [listRef]);

    return { scrollParent, offsetTop };
}

export const Logs: React.FC<{ operation: OperationRow; operationId: string; isLive: boolean }> = ({ operation, operationId, isLive }) => {
    const env = useStore((state) => state.env);
    const [search, setSearch] = useState<string | undefined>();
    const [debouncedSearch, setDebouncedSearch] = useState<string | undefined>();
    const [level, setLevel] = useState<LevelFilter>('all');
    const [order, setOrder] = useState<Order>('asc');
    const [openId, setOpenId] = useState<string | null>(null);
    const toolbarRef = useStickyHeight<HTMLDivElement>('--logs-toolbar-height');
    const headerRef = useStickyHeight<HTMLTableSectionElement>('--table-header-height');

    useDebounce(() => setDebouncedSearch(search), 250, [search]);

    const { data, isLoading, isError, isFetching, isFetchingNextPage, fetchNextPage, fetchPreviousPage, refetch } = useInfiniteQuery<
        SearchMessages['Success'],
        SearchMessages['Errors'],
        { pages: SearchMessages['Success'][] },
        unknown[],
        { before: string | null } | { after: string | null } | null
    >({
        queryKey: [env, 'logs:messages:infinite', operationId, debouncedSearch, level, order],
        queryFn: async ({ pageParam, signal }) => {
            const res = await apiFetch(`/api/v1/logs/messages?env=${env}`, {
                method: 'POST',
                body: JSON.stringify({
                    operationId,
                    limit: PAGE_SIZE,
                    search: debouncedSearch,
                    levels: level === 'all' ? undefined : [level],
                    order,
                    cursorAfter: pageParam && 'after' in pageParam ? pageParam.after : undefined,
                    cursorBefore: pageParam && 'before' in pageParam ? pageParam.before : undefined
                } satisfies SearchMessages['Body']),
                signal
            });
            if (res.status !== 200) {
                throw new APIError({ res, json: (await res.json()) as Record<string, unknown> });
            }

            return (await res.json()) as SearchMessages['Success'];
        },
        initialPageParam: null,
        staleTime: isLive ? 0 : 10_000,
        gcTime: isLive ? 0 : 10_000,
        getNextPageParam: (lastPage) => ({ after: lastPage.pagination.cursorAfter }),
        getPreviousPageParam: (firstPage) => ({ before: firstPage.pagination.cursorBefore }),
        // Refetching would reload every page ever loaded
        refetchOnWindowFocus: false,
        refetchOnMount: false
    });

    const messages = useMemo<MessageRow[]>(() => data?.pages.flatMap((page) => page.data) ?? [], [data]);

    // Only the page at the newest edge carries the current total and counts.
    const newestPage = order === 'asc' ? data?.pages.at(-1) : data?.pages[0];
    const total = newestPage?.pagination.total ?? 0;

    // Kept across level switches, so the counts don't blank out while the new level loads
    const [levelCounts, setLevelCounts] = useState<Record<LogLevel, number>>();
    useEffect(() => {
        if (newestPage?.levelCounts) {
            setLevelCounts(newestPage.levelCounts);
        }
    }, [newestPage]);

    const hasMore = messages.length < total;
    const allLoaded = Boolean(data) && !hasMore;

    const fetchNewLines = () => {
        if (order === 'desc') {
            void fetchPreviousPage({ cancelRefetch: false });
        } else if (allLoaded) {
            void fetchNextPage({ cancelRefetch: false });
        }
    };
    const pageVisible = usePageVisible(() => {
        if (isLive) {
            fetchNewLines();
        }
    });
    useInterval(fetchNewLines, isLive && pageVisible ? 5000 : null);

    const listRef = useRef<HTMLTableSectionElement>(null);
    const { scrollParent, offsetTop } = useScrollParent(listRef);
    const sentinelRef = useInfiniteScroll({ hasNextPage: hasMore, isFetchingNextPage, fetchNextPage: () => fetchNextPage({ cancelRefetch: false }) });

    const rowVirtualizer = useVirtualizer({
        count: messages.length,
        getScrollElement: () => scrollParent,
        estimateSize: () => ROW_HEIGHT_PX,
        getItemKey: (index) => messages[index]?.id ?? index,
        overscan: 10,
        scrollMargin: offsetTop
    });

    const pinnedToBottom = useRef(false);
    useEffect(() => {
        if (!scrollParent) {
            return;
        }
        const onScroll = () => {
            pinnedToBottom.current = scrollParent.scrollHeight - scrollParent.scrollTop - scrollParent.clientHeight < 8;
        };
        scrollParent.addEventListener('scroll', onScroll, { passive: true });
        return () => scrollParent.removeEventListener('scroll', onScroll);
    }, [scrollParent]);
    const lineCount = messages.length;
    useLayoutEffect(() => {
        if (order === 'asc' && isLive && pinnedToBottom.current && scrollParent) {
            scrollParent.scrollTop = scrollParent.scrollHeight;
        }
    }, [lineCount, order, isLive, scrollParent]);

    const toggledId = useRef<string | null>(null);
    // By default the virtualizer shifts the scroll by a resized row's change in height, which would move the line just toggled out of view.
    rowVirtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item, _delta, instance) =>
        item.key !== toggledId.current && item.start < (instance.scrollOffset ?? 0);
    const onToggle = useCallback(
        (id: string) => {
            toggledId.current = id;
            setOpenId(openId === id ? null : id);
            window.setTimeout(() => {
                if (toggledId.current === id) {
                    toggledId.current = null;
                }
            }, 500);
        },
        [openId]
    );
    const totalSize = rowVirtualizer.getTotalSize();
    // Reruns on totalSize: the panel can't scroll to the line's end until the virtualizer measures it.
    useLayoutEffect(() => {
        const row = toggledId.current ? listRef.current?.querySelector(`[data-log-id="${CSS.escape(toggledId.current)}"]`) : null;
        if (!row || !scrollParent) {
            return;
        }
        const rowRect = row.getBoundingClientRect();
        const viewRect = scrollParent.getBoundingClientRect();
        // Where the column header sticks, not where it is now: before the panel scrolls, it sits lower.
        const header = listRef.current?.previousElementSibling;
        const visibleTop = header instanceof HTMLElement ? viewRect.top + parseFloat(getComputedStyle(header).top) + header.offsetHeight : viewRect.top;
        if (openId !== toggledId.current) {
            if (rowRect.top < visibleTop) {
                scrollParent.scrollTop -= visibleTop - rowRect.top;
            }
            return;
        }
        const overflow = rowRect.bottom - viewRect.bottom;
        if (overflow > 0) {
            scrollParent.scrollTop += Math.max(0, Math.min(overflow, rowRect.top - visibleTop));
        }
    }, [openId, totalSize, scrollParent]);

    const filtered = Boolean(debouncedSearch) || level !== 'all';

    return (
        <section className="flex flex-col gap-2 [--table-sticky-top:calc(var(--panel-header-height,0px)+var(--logs-toolbar-height,0px))]">
            <div className="flex min-h-7 items-center gap-2">
                <h3 className="type-label-md text-text-strong">Logs</h3>
                {data && (
                    <span className="type-text-regular-sm text-text-muted">
                        {formatQuantity(total)} {total === 1 ? 'log' : 'logs'}
                    </span>
                )}
                {operation.operation.type === 'sync' && operation.operation.action === 'run' && (
                    <span className="flex items-center type-text-regular-sm text-text-muted">
                        <InfoTooltip size="sm">
                            Only some successful HTTP calls are stored for sync runs. Errors, warnings and other lines are always stored.
                        </InfoTooltip>
                        Sampling is on
                    </span>
                )}
            </div>

            <div ref={toolbarRef} className="sticky top-[var(--panel-header-height,0px)] z-10 -my-2 flex flex-wrap items-center gap-2 bg-surface-panel py-2">
                <div className="min-w-48 flex-1">
                    <InputGroup>
                        <InputGroupAddon>
                            <Search />
                        </InputGroupAddon>
                        <InputGroupInput value={search ?? ''} placeholder="Search logs…" onChange={(e) => setSearch(e.target.value)} />
                        {search && (
                            <InputGroupAddon align="inline-end">
                                <InputGroupButton
                                    label="Clear search"
                                    variant="ghost"
                                    size="icon-xs"
                                    onClick={() => {
                                        setDebouncedSearch('');
                                        setSearch('');
                                    }}
                                >
                                    <X />
                                </InputGroupButton>
                            </InputGroupAddon>
                        )}
                    </InputGroup>
                </div>
                <SegmentedControl
                    aria-label="Level"
                    value={level}
                    onValueChange={(value) => {
                        setOpenId(null);
                        setLevel(levelOptions.find((option) => option.value === value)?.value ?? 'all');
                    }}
                >
                    {levelOptions.map((option) => (
                        <SegmentedControlItem
                            key={option.value}
                            value={option.value}
                            count={levelCounts ? formatQuantity(levelCount(levelCounts, option.value)) : undefined}
                            disabled={!isLive && option.value !== 'all' && option.value !== level && levelCounts?.[option.value] === 0}
                        >
                            {option.label}
                        </SegmentedControlItem>
                    ))}
                </SegmentedControl>
            </div>

            <Table variant="bordered" columns={LOG_COLUMNS} role="treegrid" aria-label="Logs">
                <TableHeader ref={headerRef} sticky>
                    <TableRow>
                        <TableHead>
                            <TableSortButton
                                label="Timestamp"
                                direction={order}
                                directionLabels={{ asc: 'oldest first', desc: 'newest first' }}
                                onClick={() => {
                                    setOpenId(null);
                                    setOrder(order === 'asc' ? 'desc' : 'asc');
                                }}
                            />
                        </TableHead>
                        <TableHead>Level</TableHead>
                        <TableHead>Message</TableHead>
                        <TableHead align="end">Duration</TableHead>
                    </TableRow>
                </TableHeader>

                <TableBody ref={listRef} data-owns-arrow-keys height={rowVirtualizer.getTotalSize()}>
                    {rowVirtualizer.getVirtualItems().map((item) => {
                        const message = messages[item.index];
                        if (!message) {
                            return null;
                        }
                        return (
                            <LogRow
                                key={item.key}
                                ref={rowVirtualizer.measureElement}
                                data-index={item.index}
                                data-log-id={message.id}
                                offset={item.start - rowVirtualizer.options.scrollMargin}
                                message={message}
                                functionName={operation.syncConfigName}
                                open={openId === message.id}
                                onToggle={() => onToggle(message.id)}
                            />
                        );
                    })}
                </TableBody>

                {messages.length === 0 && (
                    <TableBody>
                        {isLoading && (
                            <TableRow>
                                <TableCell>
                                    <Skeleton className="w-20" />
                                </TableCell>
                                <TableCell>
                                    <Skeleton className="w-10" />
                                </TableCell>
                                <TableCell>
                                    <Skeleton className="w-48" />
                                </TableCell>
                                <TableCell />
                            </TableRow>
                        )}
                        {!isFetching && isError && (
                            <TableRow>
                                <TableCell fullWidth>
                                    <EmptyState
                                        className="py-10"
                                        icon={<CircleAlert />}
                                        title="Couldn't load the logs"
                                        description="Something went wrong while loading them. Try again in a moment."
                                        actions={
                                            <Button variant="outline" size="sm" onClick={() => void refetch()}>
                                                <RotateCcw />
                                                Try again
                                            </Button>
                                        }
                                    />
                                </TableCell>
                            </TableRow>
                        )}
                        {!isLoading && !isError && (
                            <TableRow>
                                <TableCell fullWidth>
                                    <p className="py-2 type-text-regular-sm text-text-muted">{filtered ? 'No logs match' : 'No logs'}</p>
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                )}
            </Table>
            {hasMore && <div ref={sentinelRef} className="h-px" />}
        </section>
    );
};
