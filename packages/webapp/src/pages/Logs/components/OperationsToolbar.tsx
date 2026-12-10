import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button, InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupKbd, LinkButton, StatusIndicator } from '@nangohq/design-system';

import { TimeRangePicker } from '@/components/patterns/TimeRangePicker';
import { FilterMenu, toggled } from '@/components/ui/FilterMenu';
import { FilterTrigger } from '@/components/ui/FilterTrigger';
import { useSearchQueryState } from '@/hooks/useSearchQueryState';
import { globalEnv } from '@/utils/env';
import { freeze, roundDuration } from '@/utils/timeRange';
import { cn } from '@/utils/utils';
import { usePrefetchSearchFilters } from '../../../hooks/useLogs';
import { useStore } from '../../../store';
import { track } from '../../../utils/analytics';
import { logsTimeRangePresets } from '../../../utils/logs';
import { statusOptions, typesOptions } from '../constants';
import { useLogsFilterReset, useLogsFilters } from '../filters';
import { groupState, toggleGroup, toggleSubtype, typeLabel } from '../typeFilter';
import { CopyRangeLink } from './CopyRangeLink';
import { MoreFilters } from './MoreFilters';
import { OperationStatus } from './OperationStatus';
import { RemoteFilterMenu } from './RemoteFilterMenu';
import { useToolbarRows } from './useToolbarRows';

import type { LogsState, LogsType } from '../constants';
import type { MoreFilter } from './MoreFilters';
import type { FilterCheckState, FilterMenuOption } from '@/components/ui/FilterMenu';
import type { TimeRange } from '@/utils/timeRange';
import type { AnalyticsEventProperties } from '@nangohq/types';

type LogsFilter = AnalyticsEventProperties<'logs:filter_update'>['filter'];
type FacetKey = 'status' | 'type' | 'integration';

const statusMenuOptions: FilterMenuOption[] = statusOptions.map((option) => ({
    value: option.value,
    label: option.label,
    icon: <OperationStatus state={option.value} withLabel={false} animated={false} />
}));

const typeMenuOptions: FilterMenuOption[] = typesOptions.map((option) => ({ value: option.value, label: option.label, children: option.children }));

const LogsSearch: React.FC<{ containerRef: React.Ref<HTMLDivElement>; fullWidth: boolean }> = ({ containerRef, fullWidth }) => {
    const [search, setSearch] = useSearchQueryState();
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) {
                return;
            }
            const target = e.target as HTMLElement | null;
            if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
                return;
            }
            e.preventDefault();
            inputRef.current?.focus();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, []);

    return (
        <div ref={containerRef} className={cn('min-w-40 grow', fullWidth ? 'order-1' : 'w-40 max-w-64')}>
            <InputGroup size="sm">
                <InputGroupAddon>
                    <Search />
                </InputGroupAddon>
                <InputGroupInput
                    ref={inputRef}
                    size="sm"
                    placeholder="Search log messages…"
                    aria-label="Search log messages"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                            e.currentTarget.blur();
                        }
                    }}
                />
                <InputGroupAddon align="inline-end">
                    {search ? (
                        <InputGroupButton label="Clear search" variant="ghost" size="icon-xs" onClick={() => setSearch('')}>
                            <X />
                        </InputGroupButton>
                    ) : (
                        <InputGroupKbd>/</InputGroupKbd>
                    )}
                </InputGroupAddon>
            </InputGroup>
        </div>
    );
};

export const OperationsToolbar: React.FC<{ count: React.ReactNode }> = ({ count }) => {
    const [search] = useSearchQueryState();
    const filters = useLogsFilters();
    const prefetch = usePrefetchSearchFilters(useStore((state) => state.env));
    const [openFacet, setOpenFacet] = useState<FacetKey | null>(null);
    const { twoRows, toolbarRef, searchRef, filtersRef, controlsRef } = useToolbarRows();

    const facetProps = (key: FacetKey) => ({
        open: openFacet === key,
        onOpenChange: (open: boolean) => setOpenFacet(open ? key : null)
    });

    const tracked =
        <T,>(filter: LogsFilter, set: (value: T[]) => unknown) =>
        (value: T[]) => {
            track('logs:filter_update', { filter });
            void set(value);
        };
    const setStates = tracked<LogsState>('status', filters.setStates);
    const setTypes = tracked<LogsType>('type', filters.setTypes);

    const typeCheckState = (value: string): FilterCheckState => {
        const group = typesOptions.find((option) => option.value === value);
        if (group) {
            const state = groupState(filters.types, group);
            if (state === 'all') return 'checked';
            return state === 'partial' ? 'indeterminate' : 'unchecked';
        }
        const parent = typesOptions.find((option) => option.children?.some((child) => child.value === value));
        return filters.types.includes(value as LogsType) || (parent && filters.types.includes(parent.value)) ? 'checked' : 'unchecked';
    };

    const toggleType = (value: string) => {
        const group = typesOptions.find((option) => option.value === value);
        if (group) {
            setTypes(toggleGroup(filters.types, group));
            return;
        }
        const parent = typesOptions.find((option) => option.children?.some((child) => child.value === value));
        setTypes(parent ? toggleSubtype(filters.types, parent, value as LogsType) : toggled(filters.types, value as LogsType));
    };

    const moreFilters: MoreFilter[] = [
        {
            key: 'connection',
            label: 'Connection',
            category: 'connection',
            selected: filters.connections,
            onChange: tracked('connection', filters.setConnections)
        },
        { key: 'function', label: 'Function', category: 'syncConfig', selected: filters.syncs, onChange: tracked('script', filters.setSyncs) },
        {
            key: 'agentSession',
            label: 'Agent session',
            category: 'agentSession',
            selected: filters.agentSessions,
            onChange: tracked('agent_session', filters.setAgentSessions)
        }
    ];

    const { anyFilter, clearAll } = useLogsFilterReset();

    const onRangeChange = (range: TimeRange) => {
        track('logs:filter_update', { filter: 'period' });
        void filters.setRange(range);
    };

    const toggleLive = () => {
        const { range } = filters;
        onRangeChange(range.kind === 'relative' ? freeze(range) : { kind: 'relative', ms: roundDuration(range.to.getTime() - range.from.getTime()) });
    };

    return (
        <div ref={toolbarRef} className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
            <LogsSearch containerRef={searchRef} fullWidth={twoRows} />
            <div ref={filtersRef} className={cn('flex flex-wrap items-center gap-1.5', twoRows && 'order-3 basis-full')}>
                <FilterMenu
                    label="Status"
                    trigger={
                        <FilterTrigger
                            label="Status"
                            count={filters.states.length}
                            selectedLabel={statusOptions.find((option) => option.value === filters.states[0])?.label}
                        />
                    }
                    {...facetProps('status')}
                    options={statusMenuOptions}
                    selected={filters.states}
                    onToggle={(value) => setStates(toggled(filters.states, value as LogsState))}
                    onClear={() => setStates([])}
                />
                <FilterMenu
                    label="Type"
                    trigger={
                        <FilterTrigger
                            label="Type"
                            count={filters.types.length}
                            selectedLabel={filters.types[0] && typeLabel(filters.types[0], typesOptions)}
                        />
                    }
                    {...facetProps('type')}
                    options={typeMenuOptions}
                    selected={filters.types}
                    checkState={typeCheckState}
                    onToggle={toggleType}
                    onClear={() => setTypes([])}
                />
                <RemoteFilterMenu
                    label="Integration"
                    category="integration"
                    selected={filters.integrations}
                    onChange={tracked('integration', filters.setIntegrations)}
                    trigger={
                        <FilterTrigger
                            label="Integration"
                            count={filters.integrations.length}
                            selectedLabel={filters.integrations[0]}
                            onPointerEnter={() => prefetch('integration')}
                            onFocus={() => prefetch('integration')}
                        />
                    }
                    {...facetProps('integration')}
                />
                <MoreFilters filters={moreFilters} />
                {anyFilter && (
                    <div className="px-1">
                        <LinkButton tone="accent" size="sm" onClick={clearAll}>
                            Clear filters
                        </LinkButton>
                    </div>
                )}
            </div>
            <div ref={controlsRef} className={cn('ml-auto flex shrink-0 items-center gap-1.5 pl-1.5', twoRows && 'order-2')}>
                {count && <span className="pr-1.5 whitespace-nowrap type-text-regular-xs text-text-secondary tabular-nums">{count}</span>}
                <TimeRangePicker
                    value={filters.range}
                    onChange={onRangeChange}
                    presets={logsTimeRangePresets}
                    retentionDays={globalEnv.logsRetentionDays}
                    noun="Logs"
                />
                {!search && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={toggleLive}
                        title={
                            filters.isLive ? 'Showing new operations as they arrive. Click to pause.' : 'Paused. Click to show new operations as they arrive.'
                        }
                    >
                        <StatusIndicator tone={filters.isLive ? 'success' : 'muted'} pulse={filters.isLive}>
                            {filters.isLive ? 'Live' : 'Paused'}
                        </StatusIndicator>
                    </Button>
                )}
                <CopyRangeLink range={filters.range} presets={logsTimeRangePresets} />
            </div>
        </div>
    );
};
