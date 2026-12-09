import { ArrowUpRight, CircleAlert, LoaderCircle, RotateCcw, ScrollText, SearchX } from 'lucide-react';
import { parseAsArrayOf, parseAsStringLiteral, useQueryState } from 'nuqs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Helmet } from 'react-helmet';

import {
    Badge,
    Button,
    DockedPanelLayout,
    DockedPanelMain,
    LinkButton,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from '@nangohq/design-system';

import { NoticePanel } from '@/components/patterns/NoticePanel';
import { TimeRangePicker } from '@/components/patterns/TimeRangePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { FilterMenu, toggled } from '@/components/ui/FilterMenu';
import { FilterTrigger } from '@/components/ui/FilterTrigger';
import { Separator } from '@/components/ui/Separator';
import { Skeleton } from '@/components/ui/Skeleton';
import { useApiGetAuditTrail } from '@/hooks/useAudit';
import { useListKeyboardNavigation } from '@/hooks/useListKeyboardNavigation';
import { useMeta } from '@/hooks/useMeta';
import { usePermissions } from '@/hooks/usePermissions';
import { useTimeRangeQueryState } from '@/hooks/useTimeRangeQueryState';
import { useUser } from '@/hooks/useUser';
import DashboardLayout from '@/layout/DashboardLayout';
import { globalEnv } from '@/utils/env';
import { days, hours, serializeTimeRange } from '@/utils/timeRange';
import { formatDateToLogFormat, formatKeyToLabel } from '@/utils/utils';
import { STATUS_PAGE_URL } from '../Logs/constants';
import { formatOperationTime } from '../Logs/format';
import { AuditEventPanel } from './components/AuditEventPanel';
import { AuditExportDialog } from './components/AuditExportDialog';
import { OutcomeStatus } from './components/OutcomeStatus';
import {
    actionOptionsForResources,
    actionsForResources,
    actionValues,
    actorLabel,
    eventLabel,
    resourceLabel,
    resourceOptions,
    resourcesOwningActions,
    resourceValues,
    targetsSummary,
    viaLabel,
    withoutAll
} from './constants';

import type { TimeRange, TimeRangePreset } from '@/utils/timeRange';
import type { ApiAuditTrailEvent, AuditAction, AuditResource } from '@nangohq/types';

const parseResources = parseAsArrayOf(parseAsStringLiteral(resourceValues), ',').withDefault([]);
const parseActions = parseAsArrayOf(parseAsStringLiteral(actionValues), ',').withDefault([]);

const auditTimeRangePresets: TimeRangePreset[] = [
    { label: 'Last hour', ms: hours(1) },
    { label: 'Last 24 hours', ms: hours(24) },
    { label: 'Last 7 days', ms: days(7) },
    { label: 'Last 14 days', ms: days(14) },
    { label: 'Last 30 days', ms: days(30) },
    { label: 'Last 90 days', ms: days(90) }
];
const DEFAULT_RANGE_MS = days(14);
const defaultAuditTimeRange: TimeRange = { kind: 'relative', ms: DEFAULT_RANGE_MS };

type Facet = 'resource' | 'action';

const AUDIT_DOCS_URL = 'https://nango.dev/docs/guides/platform/audit-trail';
const SKELETON_ROWS = 16;
const GRID_COLUMNS = '136px minmax(160px, 1.2fr) minmax(180px, 1fr) minmax(140px, 1.2fr) 96px';
const GRID_COLUMNS_WITH_PANEL = '136px minmax(120px, 1fr) minmax(140px, 1fr) 96px';

function resourcesToQuery(resources: AuditResource[], actions: AuditAction[]): AuditResource[] {
    if (resources.length) {
        return resources;
    }
    if (actions.length) {
        return resourcesOwningActions(actions);
    }
    return [];
}

function skeletonWidths(row: number, panelOpen: boolean): number[] {
    const time = 60;
    const actor = 90 + ((row * 13) % 50);
    const event = 100 + ((row * 29) % 60);
    const target = 120 + ((row * 17) % 80);
    const outcome = 58;
    return panelOpen ? [time, actor, event, outcome] : [time, actor, event, target, outcome];
}

const TargetCell: React.FC<{ targets: ApiAuditTrailEvent['targets'] }> = ({ targets }) => {
    const summary = targetsSummary(targets);
    if (!summary) {
        return <>—</>;
    }
    return (
        <div className="flex min-w-0 items-center gap-2">
            <span className="truncate">{summary.first}</span>
            {summary.rest > 0 && <Badge variant="secondary">+{summary.rest}</Badge>}
        </div>
    );
};

export const AuditShow: React.FC = () => {
    const { data: metaData } = useMeta();
    const meta = metaData?.data;
    const { user } = useUser();
    const { can } = usePermissions();
    const canReadAuditTrail = can('account:audit_trail:read');
    const [rawResources, setResources] = useQueryState('resources', parseResources);
    const [rawActions, setActions] = useQueryState('actions', parseActions);
    const { range, setRange } = useTimeRangeQueryState(defaultAuditTimeRange);
    const [selected, setSelected] = useState<ApiAuditTrailEvent | null>(null);
    const [openFacet, setOpenFacet] = useState<Facet | null>(null);

    const resourceSelection = useMemo(() => withoutAll(rawResources), [rawResources]);
    const actionOptions = useMemo(() => actionOptionsForResources(resourceSelection), [resourceSelection]);

    // Reconciled here, not in the change handler: a selection also arrives from the URL.
    const actionSelection = useMemo(() => {
        const offered = actionsForResources(resourceSelection);
        return withoutAll(rawActions).filter((action) => offered.has(action));
    }, [rawActions, resourceSelection]);

    const resourceFilter = useMemo(() => resourcesToQuery(resourceSelection, actionSelection), [resourceSelection, actionSelection]);

    // Only read audit data once the flag and the caller's permission are confirmed; stays idle otherwise.
    const { data, isLoading, isError, isFetchNextPageError, refetch, isFetchingNextPage, hasNextPage, fetchNextPage } = useApiGetAuditTrail(
        { range, resources: resourceFilter, actions: actionSelection },
        { enabled: meta?.auditTrail === true && canReadAuditTrail }
    );
    const events = useMemo(() => data?.pages.flatMap((page) => page.data) ?? [], [data]);
    const loadFailed = isError && !isFetchNextPageError && events.length === 0;

    const queryInputs = [serializeTimeRange(range), resourceFilter.join(','), actionSelection.join(',')].join('|');
    useEffect(() => {
        setSelected(null);
    }, [queryInputs]);

    const selectedIndex = selected ? events.findIndex((event) => event.id === selected.id) : -1;
    const previousEvent = selectedIndex > 0 ? events[selectedIndex - 1] : undefined;
    const nextEvent = selectedIndex >= 0 ? events[selectedIndex + 1] : undefined;
    const select = useCallback((event: ApiAuditTrailEvent) => {
        setSelected(event);
        document.querySelector(`tr[data-event-id="${CSS.escape(event.id)}"]`)?.scrollIntoView({ block: 'nearest' });
    }, []);
    const toggle = (event: ApiAuditTrailEvent) => setSelected(selected?.id === event.id ? null : event);

    const eventIds = useMemo(() => events.map((event) => event.id), [events]);
    const onKeyboardSelect = useCallback(
        (open: boolean, id: string) => {
            const event = open ? events.find((candidate) => candidate.id === id) : undefined;
            if (event) {
                select(event);
            } else {
                setSelected(null);
            }
        },
        [events, select]
    );
    const onKeyboardGoTo = useCallback((id: string) => onKeyboardSelect(true, id), [onKeyboardSelect]);
    const { cursorId } = useListKeyboardNavigation({
        ids: eventIds,
        selectedId: selected?.id ?? null,
        rowAttribute: 'data-event-id',
        onSelect: onKeyboardSelect,
        onGoTo: onKeyboardGoTo
    });
    const tabStopId = cursorId ?? eventIds[0];

    const lastSelectedId = useRef(selected?.id);
    useEffect(() => {
        const closedId = lastSelectedId.current;
        lastSelectedId.current = selected?.id;
        if (closedId && !selected) {
            document.querySelector<HTMLElement>(`tr[data-event-id="${CSS.escape(closedId)}"]`)?.focus({ preventScroll: true });
        }
    }, [selected]);

    const [scrollNode, setScrollNode] = useState<HTMLDivElement | null>(null);
    const [loadMoreNode, observeLoadMore] = useState<HTMLDivElement | null>(null);
    useEffect(() => {
        if (!loadMoreNode || !scrollNode) {
            return;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    void fetchNextPage();
                }
            },
            // Keyboard navigation scrolls only as far as the selected row, which stops short of the sentinel.
            { root: scrollNode, rootMargin: '0px 0px 200px 0px' }
        );
        observer.observe(loadMoreNode);
        return () => observer.disconnect();
    }, [loadMoreNode, scrollNode, fetchNextPage]);
    // Absent when the count failed, in which case say nothing rather than pass the loaded rows off as the total.
    const total = data?.pages.at(-1)?.total;
    const showLoading = !meta || !user || isLoading;
    const anyFilter = resourceSelection.length > 0 || actionSelection.length > 0;
    const isDefaultView = !anyFilter && range.kind === 'relative' && range.ms === DEFAULT_RANGE_MS;

    const facetProps = (facet: Facet) => ({
        open: openFacet === facet,
        onOpenChange: (open: boolean) => setOpenFacet(open ? facet : null)
    });

    const clearFilters = () => {
        void setResources([]);
        void setActions([]);
    };

    // Menu entry + route are gated on the flag and the permission, but guard direct navigation too.
    if (meta && !meta.auditTrail) {
        return (
            <DashboardLayout>
                <Helmet>
                    <title>Audit trail - Nango</title>
                </Helmet>
                <NoticePanel title="Audit trail not enabled">The audit trail is not enabled for this account.</NoticePanel>
            </DashboardLayout>
        );
    }

    if (user && !canReadAuditTrail) {
        return (
            <DashboardLayout>
                <Helmet>
                    <title>Audit trail - Nango</title>
                </Helmet>
                <NoticePanel title="Access denied">Your role does not have access to the audit trail.</NoticePanel>
            </DashboardLayout>
        );
    }

    let resultCount: string | null = null;
    if (showLoading) {
        resultCount = 'Loading…';
    } else if (!loadFailed && total && total.value > 0) {
        const noun = total.value === 1 && total.relation === 'eq' ? 'event' : 'events';
        resultCount = `${total.value.toLocaleString()}${total.relation === 'gte' ? '+' : ''} ${noun} found`;
    }

    const showTable = showLoading || events.length > 0;
    const now = new Date();

    return (
        <DashboardLayout className="h-full p-0">
            <Helmet>
                <title>Audit trail - Nango</title>
            </Helmet>

            <div className="flex h-full min-h-0 flex-col gap-3 pt-5">
                <div className="flex flex-wrap items-center gap-1.5 px-5">
                    <FilterMenu
                        label="Resource"
                        trigger={
                            <FilterTrigger
                                label="Resource"
                                count={resourceSelection.length}
                                selectedLabel={resourceSelection[0] && resourceLabel(resourceSelection[0])}
                            />
                        }
                        {...facetProps('resource')}
                        options={resourceOptions}
                        selected={resourceSelection}
                        onToggle={(value) => void setResources(toggled(resourceSelection, value as (typeof resourceSelection)[number]))}
                        onClear={() => void setResources([])}
                    />
                    <FilterMenu
                        label="Action"
                        trigger={
                            <FilterTrigger
                                label="Action"
                                count={actionSelection.length}
                                selectedLabel={actionSelection[0] && formatKeyToLabel(actionSelection[0])}
                            />
                        }
                        {...facetProps('action')}
                        options={actionOptions}
                        selected={actionSelection}
                        onToggle={(value) => void setActions(toggled(actionSelection, value as (typeof actionSelection)[number]))}
                        onClear={() => void setActions([])}
                        searchable
                        searchPlaceholder="Search actions…"
                    />
                    <TimeRangePicker
                        value={range}
                        onChange={(next) => void setRange(next)}
                        presets={auditTimeRangePresets}
                        retentionDays={globalEnv.auditRetentionDays}
                        noun="Audit events"
                        align="start"
                    />
                    {anyFilter && (
                        <div className="px-1">
                            <LinkButton tone="accent" size="sm" onClick={clearFilters}>
                                Clear filters
                            </LinkButton>
                        </div>
                    )}
                    <div className="ml-auto flex items-center gap-3 whitespace-nowrap type-text-regular-xs text-text-secondary tabular-nums">
                        {resultCount && (
                            <>
                                {resultCount}
                                {/* Overrides the primitive's own `h-full`, which resolves to 0 against this auto-height row. */}
                                <Separator orientation="vertical" className="data-[orientation=vertical]:h-5" />
                            </>
                        )}
                        <AuditExportDialog
                            query={{ range, resources: resourceFilter, actions: actionSelection }}
                            selection={{ resources: resourceSelection, actions: actionSelection }}
                            total={total}
                            disabled={showLoading || loadFailed}
                        />
                    </div>
                </div>

                <DockedPanelLayout>
                    <DockedPanelMain>
                        <div ref={setScrollNode} className="min-h-0 flex-1 scroll-pt-8 overflow-y-auto">
                            {!showLoading && loadFailed && (
                                <EmptyState
                                    icon={<CircleAlert />}
                                    title="Couldn't load audit events"
                                    description="Something went wrong while loading the audit trail. Try again in a moment."
                                    actions={
                                        <>
                                            <Button variant="outline" size="sm" onClick={() => void refetch()}>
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
                            )}

                            {!showLoading && !loadFailed && events.length === 0 && isDefaultView && (
                                <EmptyState
                                    icon={<ScrollText />}
                                    title="No audit events"
                                    description="Changes to your account show up here: connections, integration settings, team roles and sign-ins."
                                    actions={
                                        <Button asChild variant="outline" size="sm">
                                            <a href={AUDIT_DOCS_URL} target="_blank" rel="noreferrer">
                                                Read the docs
                                                <ArrowUpRight />
                                            </a>
                                        </Button>
                                    }
                                />
                            )}

                            {!showLoading && !loadFailed && events.length === 0 && !isDefaultView && (
                                <EmptyState
                                    icon={<SearchX />}
                                    title="No audit events found"
                                    description="Try changing your filters or the time range."
                                    actions={
                                        anyFilter && (
                                            <LinkButton tone="accent" size="sm" onClick={clearFilters}>
                                                Clear filters
                                            </LinkButton>
                                        )
                                    }
                                />
                            )}

                            {showTable && (
                                <Table columns={selected ? GRID_COLUMNS_WITH_PANEL : GRID_COLUMNS}>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Time</TableHead>
                                            <TableHead>Actor</TableHead>
                                            <TableHead>Event</TableHead>
                                            {!selected && <TableHead>Target</TableHead>}
                                            <TableHead>Outcome</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {showLoading &&
                                            Array.from({ length: SKELETON_ROWS }, (_, row) => (
                                                <TableRow key={row}>
                                                    {skeletonWidths(row, Boolean(selected)).map((width, column) => (
                                                        <TableCell key={column}>
                                                            <Skeleton className="max-w-full" style={{ width }} />
                                                        </TableCell>
                                                    ))}
                                                </TableRow>
                                            ))}
                                        {!showLoading &&
                                            events.map((event) => {
                                                const via = viaLabel(event.via);
                                                return (
                                                    <TableRow
                                                        key={event.id}
                                                        interactive
                                                        selected={selected?.id === event.id}
                                                        tabIndex={event.id === tabStopId ? 0 : -1}
                                                        data-event-id={event.id}
                                                        aria-label={`${eventLabel(event)} by ${actorLabel(event.actor)}`}
                                                        onClick={() => toggle(event)}
                                                    >
                                                        <TableCell>
                                                            <span
                                                                className="truncate type-code-regular-sm text-text-muted"
                                                                title={formatDateToLogFormat(event.occurredAt)}
                                                            >
                                                                {formatOperationTime(event.occurredAt, now)}
                                                            </span>
                                                        </TableCell>
                                                        <TableCell>
                                                            <span className="truncate">
                                                                {actorLabel(event.actor)}
                                                                {via && <span className="text-text-muted"> via {via}</span>}
                                                            </span>
                                                        </TableCell>
                                                        <TableCell>
                                                            <span className="truncate">{eventLabel(event)}</span>
                                                        </TableCell>
                                                        {!selected && (
                                                            <TableCell>
                                                                <TargetCell targets={event.targets} />
                                                            </TableCell>
                                                        )}
                                                        <TableCell>
                                                            <OutcomeStatus outcome={event.outcome} />
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                    </TableBody>
                                </Table>
                            )}

                            {!showLoading && events.length > 0 && hasNextPage && isFetchingNextPage && (
                                <div className="flex items-center gap-2 px-5 py-3 type-text-regular-xs text-text-muted" role="status">
                                    <LoaderCircle aria-hidden className="size-3.5 animate-spin text-icon-secondary" />
                                    Loading older audit events…
                                </div>
                            )}
                            {!showLoading && events.length > 0 && hasNextPage && !isFetchingNextPage && isFetchNextPageError && (
                                <div className="flex items-center gap-2 px-5 py-3 type-text-regular-xs text-text-muted">
                                    Couldn&apos;t load older audit events.
                                    <LinkButton tone="accent" size="sm" onClick={() => void fetchNextPage()}>
                                        Try again
                                    </LinkButton>
                                </div>
                            )}
                            {!showLoading && events.length > 0 && hasNextPage && !isFetchingNextPage && !isFetchNextPageError && (
                                <div ref={observeLoadMore} className="px-5 py-3 type-text-regular-xs text-text-muted">
                                    Older audit events load as you scroll.
                                </div>
                            )}
                            {!showLoading && events.length > 0 && !hasNextPage && (
                                <div className="px-5 py-3 type-text-regular-xs text-text-muted">No older audit events in this time range.</div>
                            )}
                        </div>
                    </DockedPanelMain>
                    {selected && (
                        <AuditEventPanel
                            event={selected}
                            onClose={() => setSelected(null)}
                            onPrevious={previousEvent ? () => select(previousEvent) : undefined}
                            onNext={nextEvent ? () => select(nextEvent) : undefined}
                        />
                    )}
                </DockedPanelLayout>
            </div>
        </DashboardLayout>
    );
};
