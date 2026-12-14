import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowUp, ArrowUpRight, CircleAlert, History, List, LoaderCircle, RotateCcw, SearchX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDebounce, useInterval, useMount } from 'react-use';

import { Button, LinkButton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@nangohq/design-system';

import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { usePageVisible } from '@/hooks/usePageVisible';
import { useQueryParamHref } from '@/hooks/useQueryParamHref';
import { useSearchQueryState } from '@/hooks/useSearchQueryState';
import { operationQueryKey } from '../../../hooks/useLogs';
import { queryClient, useStore } from '../../../store';
import { track } from '../../../utils/analytics';
import { APIError, apiFetch } from '../../../utils/api';
import { globalEnv } from '../../../utils/env';
import { defaultLogsTimeRange, expandLogsTypes } from '../../../utils/logs';
import { freeze, resolveTimeRange, retentionStart, serializeTimeRange, timeRangeToParams } from '../../../utils/timeRange';
import { computeLogsGridTemplate } from '../column-sizing';
import { defaultLimit, LOGS_DOCS_URL, refreshInterval, STATUS_PAGE_URL } from '../constants';
import { useLogsFilterReset, useLogsFilters, useLogsTimeRange } from '../filters';
import { logsListState } from '../listState';
import {
    ConnectionCell,
    DurationCell,
    finishedDuration,
    FunctionCell,
    IntegrationCell,
    StatusCell,
    TimestampCell,
    timestampTitle,
    TypeCell
} from '../OperationCells';
import { countNewer, operationsListKey, syncOperationsIntoList, unfinished } from '../operationSync';

import type { LogsListState } from '../listState';
import type { GetOperation, SearchOperations, SearchOperationsData } from '@nangohq/types';

interface Props {
    onSelectOperation: (open: boolean, operationId: string) => void;
    selectedOperationId?: string | null;
    tabStopOperationId?: string | null;
    onLoadedIdsChange?: (ids: string[]) => void;
    onTotalChange?: (total: number) => void;
    onStateChange?: (state: LogsListState) => void;
    panelOpen: boolean;
}

interface CellContext {
    now: Date;
    panelOpen: boolean;
}

const columns: {
    id: string;
    header: string;
    hiddenWithPanel?: boolean;
    align?: 'start' | 'end';
    cell: (operation: SearchOperationsData, context: CellContext) => React.ReactNode;
    title?: (operation: SearchOperationsData) => string | undefined;
}[] = [
    {
        id: 'createdAt',
        header: 'Timestamp',
        cell: (operation, { now }) => <TimestampCell createdAt={operation.createdAt} now={now} />,
        title: timestampTitle
    },
    { id: 'duration', header: 'Duration', cell: (operation) => <DurationCell operation={operation} />, title: finishedDuration },
    { id: 'state', header: 'Status', cell: (operation) => <StatusCell operation={operation} /> },
    { id: 'type', header: 'Type', cell: (operation) => <TypeCell operation={operation} /> },
    {
        id: 'integration',
        header: 'Integration',
        hiddenWithPanel: true,
        cell: (operation) => <IntegrationCell operation={operation} />,
        title: (operation) => operation.integrationName ?? undefined
    },
    { id: 'function', header: 'Function', cell: (operation, { panelOpen }) => <FunctionCell operation={operation} withLogo={panelOpen} /> },
    {
        id: 'connection',
        header: 'Connection',
        hiddenWithPanel: true,
        cell: (operation) => <ConnectionCell operation={operation} />,
        title: (operation) => operation.connectionName ?? undefined
    }
];

const ROW_HEIGHT_PX = 36;
const SCROLL_TO_TOP_MS = 250;

function scrollToTopQuickly(el: HTMLElement, onDone: () => void) {
    const start = el.scrollTop;
    if (start === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        el.scrollTop = 0;
        onDone();
        return;
    }
    const startedAt = performance.now();
    const step = (now: number) => {
        const progress = Math.min((now - startedAt) / SCROLL_TO_TOP_MS, 1);
        el.scrollTop = start * (1 - progress) ** 3;
        if (progress < 1) {
            requestAnimationFrame(step);
        } else {
            onDone();
        }
    };
    requestAnimationFrame(step);
}

async function searchOperations(env: string, body: SearchOperations['Body'], signal: AbortSignal): Promise<SearchOperations['Success']> {
    const res = await apiFetch(`/api/v1/logs/operations?env=${env}`, { method: 'POST', body: JSON.stringify(body), signal });
    if (res.status !== 200) {
        throw new APIError({ res, json: (await res.json()) as Record<string, unknown> });
    }
    return (await res.json()) as SearchOperations['Success'];
}

// The server skips a filter only when it's missing or `['all']`; an empty list still builds a clause.
const nonEmpty = <T,>(values: T[]): T[] | undefined => (values.length > 0 ? values : undefined);

export const SearchAllOperations: React.FC<Props> = ({
    onSelectOperation,
    selectedOperationId,
    tabStopOperationId,
    onLoadedIdsChange,
    onTotalChange,
    onStateChange,
    panelOpen
}) => {
    const env = useStore((state) => state.env);

    const tableContainerRef = useRef<HTMLDivElement>(null);

    // --- Data fetch
    const [search] = useSearchQueryState();
    const { isLive, states, types, integrations, connections, syncs, agentSessions, range } = useLogsFilters();
    const period = serializeTimeRange(range);

    // We optimize the refresh and memory when the users is waiting for new operations (= scroll is on top)
    const [isScrollTop, setIsScrollTop] = useState(false);
    const [manualLoadMore, setManualLoadMore] = useState(true);

    const [debouncedSearch, setDebouncedSearch] = useState<string | undefined>(() => search);
    useDebounce(
        () => {
            if (search && search !== debouncedSearch) {
                track('logs:filter_update', { filter: 'search' });
            }
            setDebouncedSearch(search);
            setManualLoadMore(search !== ''); // Because it can spam the backend we disable infinite scroll
        },
        250,
        [search]
    );

    /**
     * Because we haven't build a forward pagination it's currently impossible to have a proper infinite scroll both way and a live refresh
     * - If we scroll down, new pages will load but live refresh will constantly refresh those pages which is most of the time useless
     * - If we limit the number of pages, the first page will be discarded and we'll "loose" the head with no way to going up since we don't have forward pagination
     *
     * So we trick the system with a best-effort strategy
     * - The query below use interval refresh except when you start scrolling
     * - When you scroll to the bottom, we disable interval refresh, and the infiniteQuery load the next pages
     * - When you scroll back to the top we trim all the pages so they don't get refresh, and we re-enable the interval refresh
     */
    const queryKey = useMemo(
        () => [...operationsListKey(env), states, types, integrations, connections, syncs, agentSessions, period, debouncedSearch],
        [env, states, types, integrations, connections, syncs, agentSessions, period, debouncedSearch]
    );
    const { data, isLoading, isError, isFetching, isFetchingNextPage, isPlaceholderData, hasNextPage, fetchNextPage, refetch } = useInfiniteQuery<
        SearchOperations['Success'],
        SearchOperations['Errors'],
        { pages: SearchOperations['Success'][] },
        unknown[],
        string | null
    >({
        queryKey,
        queryFn: async ({ pageParam, signal }) => {
            const resolved = resolveTimeRange(range);
            const periodCopy: SearchOperations['Body']['period'] = { from: resolved.from.toISOString(), to: resolved.to.toISOString() };

            return await searchOperations(
                env,
                {
                    states: nonEmpty(states),
                    types: nonEmpty(expandLogsTypes(types)),
                    integrations: nonEmpty(integrations),
                    connections: nonEmpty(connections),
                    syncs: nonEmpty(syncs),
                    agentSessions: nonEmpty(agentSessions),
                    period: periodCopy,
                    // Search filters after fetching, so a larger page saves round trips when few operations match.
                    limit: debouncedSearch ? defaultLimit * 10 : defaultLimit,
                    cursor: pageParam,
                    search: debouncedSearch
                },
                signal
            );
        },
        refetchInterval: false,
        initialPageParam: null,
        staleTime: isLive ? refreshInterval : 30_000,
        gcTime: isLive ? refreshInterval : 30_000,

        getNextPageParam: (lastGroup) => lastGroup.pagination.cursor,
        placeholderData: keepPreviousData,

        refetchOnWindowFocus: false,
        refetchOnMount: false
    });

    const polling = isLive && isScrollTop && !debouncedSearch;
    const pageVisible = usePageVisible(() => {
        if (polling) {
            void refetch({ cancelRefetch: true });
        }
    });
    useInterval(
        async () => {
            await refetch({ cancelRefetch: true });
        },
        polling && pageVisible ? refreshInterval : null
    );
    useMount(async () => {
        // We can't use standard refetchOnMount because it will refresh every pages so we force refresh the first one
        if (isLive) {
            await refetch({ cancelRefetch: true });
        }
    });

    const trim = useCallback(() => {
        queryClient.setQueryData(queryKey, (oldData: any) => {
            if (!oldData || !oldData.pages || oldData.pages.length <= 1) {
                return oldData;
            }

            return {
                ...oldData,
                pages: [oldData.pages[0]],
                pageParams: [oldData.pageParams[0]]
            };
        });
    }, [queryKey]);

    const flatData = useMemo<SearchOperationsData[]>(() => {
        return data?.pages?.flatMap((page) => page.data) ?? [];
    }, [data]);

    useEffect(() => {
        onLoadedIdsChange?.(flatData.map((op) => op.id));
    }, [flatData, onLoadedIdsChange]);

    const scrolledLive = isLive && !isScrollTop && !manualLoadMore && !debouncedSearch && pageVisible && !isPlaceholderData && flatData.length > 0;
    const { data: head } = useQuery({
        queryKey: [env, 'logs:operations:head', ...queryKey.slice(operationsListKey(env).length)],
        enabled: scrolledLive,
        refetchInterval: refreshInterval,
        queryFn: async ({ signal }) => {
            const resolved = resolveTimeRange(range);
            return await searchOperations(
                env,
                {
                    states: nonEmpty(states),
                    types: nonEmpty(expandLogsTypes(types)),
                    integrations: nonEmpty(integrations),
                    connections: nonEmpty(connections),
                    syncs: nonEmpty(syncs),
                    agentSessions: nonEmpty(agentSessions),
                    period: { from: resolved.from.toISOString(), to: resolved.to.toISOString() },
                    limit: 1
                },
                signal
            );
        }
    });
    const [jumpingToTop, setJumpingToTop] = useState(false);
    useEffect(() => {
        if (isScrollTop || !isLive) {
            setJumpingToTop(false);
        }
    }, [isScrollTop, isLive]);
    const hasNewer = !jumpingToTop && scrolledLive && head ? countNewer(head.data, flatData) > 0 : false;

    const unfinishedRows = useMemo(() => unfinished(flatData).slice(0, 500), [flatData]);
    const oldestUnfinished = unfinishedRows.at(-1);
    const { data: refreshed } = useQuery({
        queryKey: [env, 'logs:operations:status', unfinishedRows.map((o) => o.id)],
        enabled: scrolledLive && oldestUnfinished !== undefined,
        refetchInterval: refreshInterval,
        gcTime: 0,
        queryFn: async ({ signal }) =>
            await searchOperations(
                env,
                {
                    ids: unfinishedRows.map((o) => o.id),
                    period: { from: oldestUnfinished?.createdAt ?? new Date().toISOString(), to: new Date().toISOString() },
                    limit: unfinishedRows.length
                },
                signal
            )
    });
    useEffect(() => {
        // A page fetched meanwhile is built from the cache as it was when the fetch started, and would overwrite these statuses.
        if (refreshed && !isFetchingNextPage) {
            syncOperationsIntoList(queryClient, queryKey, refreshed.data);
        }
    }, [refreshed, queryKey, isFetchingNextPage]);

    const scrollToTop = useCallback(() => {
        if (tableContainerRef.current) {
            setJumpingToTop(true);
            scrollToTopQuickly(tableContainerRef.current, () => requestAnimationFrame(() => setJumpingToTop(false)));
        }
    }, []);

    const totalOperations = data?.pages?.[0]?.pagination.total ?? 0;
    useEffect(() => {
        onTotalChange?.(totalOperations);
    }, [totalOperations, onTotalChange]);

    // Without the placeholder check, changing filters on an empty list keeps the old message until the fetch ends.
    const pending = isLoading || (isPlaceholderData && flatData.length === 0);
    const listEmpty = !pending && !isError && flatData.length === 0;
    const { data: hasAnyOperation, isError: probeFailed } = useQuery({
        queryKey: [env, 'logs:operations:any'],
        enabled: listEmpty,
        staleTime: 30_000,
        queryFn: async ({ signal }) => {
            const res = await apiFetch(`/api/v1/logs/operations?env=${env}`, {
                method: 'POST',
                body: JSON.stringify({ limit: 1 } satisfies SearchOperations['Body']),
                signal
            });
            if (res.status !== 200) {
                throw new APIError({ res, json: (await res.json()) as Record<string, unknown> });
            }
            return ((await res.json()) as SearchOperations['Success']).data.length > 0;
        }
    });

    const listState = logsListState({
        rowCount: flatData.length,
        isLoading: pending,
        isError,
        // Without `probeFailed`, a failed probe leaves the skeleton up for good.
        hasAnyOperation: probeFailed || hasAnyOperation
    });
    useEffect(() => {
        onStateChange?.(listState);
    }, [listState, onStateChange]);

    const flashIds = useArrivedIds(flatData, JSON.stringify(queryKey), !data || isPlaceholderData);

    // The panel polls on its own interval. When the list sees the open operation change first, refresh the panel now.
    const selectedState = selectedOperationId ? flatData.find((op) => op.id === selectedOperationId)?.state : undefined;
    useEffect(() => {
        if (!selectedOperationId || !selectedState) {
            return;
        }
        const key = operationQueryKey(env, selectedOperationId);
        const panel = queryClient.getQueryData<GetOperation['Success']>(key);
        if (panel && panel.data.state !== selectedState) {
            void queryClient.invalidateQueries({ queryKey: key });
        }
    }, [env, selectedOperationId, selectedState]);

    const now = new Date();
    const gridTemplate = computeLogsGridTemplate(flatData, { panelOpen, now });
    const visibleColumns = panelOpen ? columns.filter((column) => !column.hiddenWithPanel) : columns;

    // --- Infinite scroll
    const totalFetched = flatData.length;
    const fetchMoreOnBottomReached = useCallback(
        (containerRefElement?: HTMLDivElement | null) => {
            if (!containerRefElement) {
                return;
            }

            const { scrollHeight, scrollTop, clientHeight } = containerRefElement;

            // We don't want to refresh or trim the pages when searching
            if (manualLoadMore) {
                return;
            }

            // once the user has scrolled within 200px of the bottom of the table, fetch more data if we can
            if (scrollHeight - scrollTop - clientHeight < 200 && !isFetching && totalFetched < totalOperations) {
                void fetchNextPage({ cancelRefetch: true });
            }
            if (scrollTop === 0 && isLive && !isScrollTop) {
                setIsScrollTop(true);
                trim();
                void refetch();
            } else if (scrollTop !== 0 && isScrollTop) {
                setIsScrollTop(false);
            }
        },
        [fetchNextPage, isFetching, totalFetched, totalOperations, isLive, isScrollTop, manualLoadMore]
    );
    useEffect(() => {
        fetchMoreOnBottomReached(tableContainerRef.current);
    }, [fetchMoreOnBottomReached]);
    const onClickLoadMore = useCallback(() => {
        setManualLoadMore(false);
    }, []);
    useEffect(() => {
        // When searching, pagination is incomplete it can be daunting to manually click the button a lot
        // So we disable manual load more until we find a next page
        if (!debouncedSearch || manualLoadMore) {
            return;
        }

        if (!hasNextPage) {
            setManualLoadMore(true);
        }

        if (data?.pages && data.pages.length > 0 && data.pages.at(-1)!.data.length > 0) {
            setManualLoadMore(true);
        }
    }, [data, hasNextPage]);

    const showMessage = listState === 'empty' || listState === 'noResults' || listState === 'error';

    // The container stays mounted in every state: the scroll handler on it is what turns Live polling on.
    return (
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto" ref={tableContainerRef} onScroll={(e) => fetchMoreOnBottomReached(e.currentTarget)}>
            {showMessage && <ListStateMessage state={listState} onRetry={() => void refetch()} />}
            <span className="sr-only" aria-live="polite">
                {hasNewer ? 'New operations' : ''}
            </span>
            <div className="sticky top-12 z-20 flex h-0 justify-center">
                <div
                    className={`h-fit rounded-ds-sm shadow-container-panel transition-[opacity,visibility] duration-200 ease-in-out ${hasNewer ? 'visible opacity-100' : 'invisible opacity-0'}`}
                >
                    <Button size="sm" variant="outline-filled" onClick={scrollToTop}>
                        <ArrowUp />
                        New operations
                    </Button>
                </div>
            </div>
            {!showMessage && (
                <Table columns={gridTemplate}>
                    <TableHeader>
                        <TableRow>
                            {visibleColumns.map((column) => (
                                <TableHead key={column.id} align={column.align}>
                                    {column.header}
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>

                    {listState === 'loading' && (
                        <TableBody>
                            {Array.from({ length: SKELETON_ROWS }, (_, row) => (
                                <TableRow key={row}>
                                    {visibleColumns.map((column) => (
                                        <TableCell key={column.id}>
                                            <Skeleton className="max-w-full" style={{ width: skeletonWidth(column.id, row) }} />
                                        </TableCell>
                                    ))}
                                </TableRow>
                            ))}
                        </TableBody>
                    )}

                    {flatData.length > 0 && (
                        <OperationsBody
                            operations={flatData}
                            columns={visibleColumns}
                            context={{ now, panelOpen }}
                            flashIds={flashIds}
                            tableContainerRef={tableContainerRef}
                            onSelectOperation={onSelectOperation}
                            selectedOperationId={selectedOperationId}
                            tabStopOperationId={tabStopOperationId}
                        />
                    )}
                </Table>
            )}

            {flatData.length > 0 && hasNextPage && manualLoadMore && (
                <div className="flex justify-center p-4">
                    <Button onClick={onClickLoadMore} variant={'outline'} loading={isFetchingNextPage}>
                        Load more
                    </Button>
                </div>
            )}
            {flatData.length > 0 && hasNextPage && !manualLoadMore && isFetchingNextPage && (
                <div className="flex items-center gap-2 px-5 py-3 type-text-regular-xs text-text-muted" role="status">
                    <LoaderCircle aria-hidden className="size-3.5 animate-spin text-icon-secondary" />
                    Loading older operations…
                </div>
            )}
            {flatData.length > 0 && hasNextPage && !manualLoadMore && !isFetchingNextPage && (
                <div className="px-5 py-3 type-text-regular-xs text-text-muted">Older operations load as you scroll.</div>
            )}
            {flatData.length > 0 && !hasNextPage && (
                <div className="px-5 py-3 type-text-regular-xs text-text-muted">No older operations in this time range.</div>
            )}
        </div>
    );
};

const SKELETON_ROWS = 16;

function skeletonWidth(columnId: string, row: number): number {
    switch (columnId) {
        case 'createdAt':
            return 60;
        case 'duration':
            return 36;
        case 'state':
            return 58;
        case 'type':
            return 44;
        case 'integration':
            return 90 + ((row * 13) % 50);
        case 'function':
            return 70 + ((row * 29) % 60);
        default:
            return 150 + ((row * 17) % 80);
    }
}

const ListStateMessage: React.FC<{ state: 'empty' | 'noResults' | 'error'; onRetry: () => void }> = ({ state, onRetry }) => {
    const { anyFilter, clearAll } = useLogsFilterReset();
    const { range, setRange } = useLogsTimeRange();
    const retentionDays = globalEnv.logsRetentionDays;
    const pastRetention = resolveTimeRange(range).to < retentionStart(retentionDays);

    switch (state) {
        case 'empty':
            return (
                <EmptyState
                    icon={<List />}
                    title="No operations"
                    description={`Each sync run, action, webhook and proxy call shows up here as an operation, with its logs. Operations are kept for ${retentionDays} days.`}
                    actions={
                        <Button asChild variant="outline" size="sm">
                            <a href={LOGS_DOCS_URL} target="_blank" rel="noreferrer">
                                Read the docs
                                <ArrowUpRight />
                            </a>
                        </Button>
                    }
                />
            );
        case 'noResults':
            if (pastRetention) {
                return (
                    <EmptyState
                        icon={<History />}
                        title="These operations are deleted"
                        description={`Logs older than ${retentionDays} days are deleted. Pick a later range.`}
                        actions={
                            <Button variant="outline" size="sm" onClick={() => void setRange(defaultLogsTimeRange)}>
                                Show last 24 hours
                            </Button>
                        }
                    />
                );
            }
            return (
                <EmptyState
                    icon={<SearchX />}
                    title="No operations found"
                    description="Try changing your filters or the time range."
                    actions={
                        anyFilter && (
                            <Button variant="outline" size="sm" onClick={clearAll}>
                                Clear filters
                            </Button>
                        )
                    }
                />
            );
        case 'error':
            return (
                <EmptyState
                    icon={<CircleAlert />}
                    title="Couldn't load logs"
                    description="Something went wrong while loading operations. Try again in a moment."
                    actions={
                        <>
                            <Button variant="outline" size="sm" onClick={onRetry}>
                                <RotateCcw />
                                Try again
                            </Button>
                            <LinkButton asChild tone="accent" size="sm" rightIcon={<ArrowUpRight />}>
                                <a href={STATUS_PAGE_URL} target="_blank" rel="noreferrer">
                                    Status page
                                </a>
                            </LinkButton>
                        </>
                    }
                />
            );
    }
};

function useArrivedIds(operations: SearchOperationsData[], resetKey: string, pending: boolean): Set<string> {
    const seen = useRef<{ key: string; ids: Set<string> } | null>(null);
    const arrived = useMemo(() => {
        const previous = seen.current?.key === resetKey ? seen.current.ids : null;
        const ids = new Set<string>();
        if (!previous || pending) {
            return ids;
        }
        // Stop at the first known row: rows below it are an older page loading, not new arrivals.
        for (const operation of operations) {
            if (previous.has(operation.id)) {
                break;
            }
            ids.add(operation.id);
        }
        return ids;
    }, [operations, resetKey, pending]);

    useEffect(() => {
        if (pending) {
            return;
        }
        const previous = seen.current?.key === resetKey ? seen.current.ids : [];
        seen.current = { key: resetKey, ids: new Set([...previous, ...operations.map((operation) => operation.id)]) };
    }, [operations, resetKey, pending]);

    return arrived;
}

const OperationsBody: React.FC<{
    operations: SearchOperationsData[];
    columns: typeof columns;
    context: CellContext;
    flashIds: Set<string>;
    tableContainerRef: React.RefObject<HTMLDivElement | null>;
    onSelectOperation: Props['onSelectOperation'];
    selectedOperationId: Props['selectedOperationId'];
    tabStopOperationId: Props['tabStopOperationId'];
}> = ({ operations, columns, context, flashIds, tableContainerRef, onSelectOperation, selectedOperationId, tabStopOperationId }) => {
    // Important: Keep the row virtualizer in the lowest component possible to avoid unnecessary re-renders.
    const rowVirtualizer = useVirtualizer<HTMLDivElement, HTMLTableRowElement>({
        count: operations.length,
        estimateSize: () => ROW_HEIGHT_PX,
        getScrollElement: () => tableContainerRef.current,
        getItemKey: (index) => operations[index]?.id ?? index,
        // Measure dynamic row height, except in firefox because it measures table border height incorrectly
        measureElement:
            typeof window !== 'undefined' && navigator.userAgent.indexOf('Firefox') === -1 ? (element) => element?.getBoundingClientRect().height : undefined,
        overscan: 5
    });

    useEffect(() => {
        const container = tableContainerRef.current;
        const index = selectedOperationId ? operations.findIndex((operation) => operation.id === selectedOperationId) : -1;
        const item = rowVirtualizer.measurementsCache[index];
        if (!container || !item) {
            return;
        }
        // Row offsets start below the sticky header, which the virtualizer's own scrollToIndex doesn't account for.
        const headerHeight = container.querySelector('thead')?.offsetHeight ?? 0;
        if (item.start < container.scrollTop) {
            container.scrollTop = item.start;
        } else if (headerHeight + item.end > container.scrollTop + container.clientHeight) {
            container.scrollTop = headerHeight + item.end - container.clientHeight;
        }
        // Only follow a change of selection, not every new page.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedOperationId]);

    const lastSelectedId = useRef(selectedOperationId);
    useEffect(() => {
        const closedId = lastSelectedId.current;
        lastSelectedId.current = selectedOperationId;
        if (closedId && !selectedOperationId) {
            tableContainerRef.current?.querySelector<HTMLElement>(`[data-operation-id="${CSS.escape(closedId)}"]`)?.focus({ preventScroll: true });
        }
    }, [selectedOperationId, tableContainerRef]);

    const virtualItems = rowVirtualizer.getVirtualItems();
    // The tab stop must be a rendered row, or Tab skips the table while that row is scrolled out of the window.
    const renderedIds = virtualItems.map((item) => operations[item.index]?.id);
    const firstVisible = virtualItems.find((item) => item.start >= (rowVirtualizer.scrollOffset ?? 0)) ?? virtualItems[0];
    const tabStopId = tabStopOperationId && renderedIds.includes(tabStopOperationId) ? tabStopOperationId : firstVisible && operations[firstVisible.index]?.id;

    const queryParamHref = useQueryParamHref();
    const { range } = useLogsTimeRange();
    // A relative range would shift by the time the link is opened, and the operation could fall out of the list.
    const frozenRange = timeRangeToParams(freeze(range));

    return (
        <TableBody height={rowVirtualizer.getTotalSize()}>
            {virtualItems.map((virtualRow) => {
                const operation = operations[virtualRow.index];
                if (!operation) {
                    return null;
                }
                return (
                    <TableRow
                        key={operation.id}
                        ref={rowVirtualizer.measureElement}
                        data-index={virtualRow.index}
                        data-operation-id={operation.id}
                        tabIndex={operation.id === tabStopId ? 0 : -1}
                        offset={virtualRow.start}
                        interactive
                        selected={operation.id === selectedOperationId}
                        flash={flashIds.has(operation.id)}
                        href={queryParamHref({ ...frozenRange, operationId: operation.id })}
                        onClick={() => onSelectOperation(operation.id !== selectedOperationId, operation.id)}
                    >
                        {columns.map((column) => (
                            <TableCell key={column.id} align={column.align} title={column.title?.(operation)}>
                                {column.cell(operation, context)}
                            </TableCell>
                        ))}
                    </TableRow>
                );
            })}
        </TableBody>
    );
};
