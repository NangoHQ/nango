import { useRef, useState } from 'react';

import { FilterMenu, FilterNavMenu, FilterTrigger, LinkButton } from '@nangohq/design-system';

import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useApiGetBillingUsageTopDimensionValues, useApiPrefetchBillingUsageTopDimensionValues } from '@/hooks/usePlan';
import { track } from '@/utils/analytics';
import { DIMENSION_LABELS, formatDimensionValue, isSearchableDimension } from '../usageBreakdown';

import type { AnyBreakdownDimension } from '../usageBreakdown';
import type { FilterNavMenuPaneProps } from '@nangohq/design-system';
import type { UsageMetric } from '@nangohq/types';

interface UsageQuery {
    metric: UsageMetric;
    env: string;
    timeframe: { start: string; end: string };
}

interface BreakdownFilterControlProps extends UsageQuery {
    dimensions: readonly AnyBreakdownDimension[];
    breakdownDimension: AnyBreakdownDimension | null;
    filter: { dimension: AnyBreakdownDimension; value: string } | null;
    onSetBreakdown: (dimension: AnyBreakdownDimension | null) => void;
    onApplyFilter: (dimension: AnyBreakdownDimension, value: string) => void;
    onClearFilter: () => void;
}

export const BreakdownFilterControl: React.FC<BreakdownFilterControlProps> = ({
    metric,
    env,
    timeframe,
    dimensions,
    breakdownDimension,
    filter,
    onSetBreakdown,
    onApplyFilter,
    onClearFilter
}) => {
    const [groupOpen, setGroupOpen] = useState(false);
    const [filterOpen, setFilterOpen] = useState(false);
    const groupTriggerRef = useRef<HTMLButtonElement>(null);
    const prefetchValues = useApiPrefetchBillingUsageTopDimensionValues(env, metric, timeframe);

    // environment_id stores an id; `null` while its name loads, so the trigger never shows the raw id.
    const filterNeedsLabel = filter?.dimension === 'environment_id';
    const filterLabelQuery = useApiGetBillingUsageTopDimensionValues(env, metric, filterNeedsLabel ? 'environment_id' : null, timeframe, '', {
        enabled: filterNeedsLabel
    });
    const filterLabelValues = filterLabelQuery.data?.pages.flatMap((p) => p.data.values) ?? null;
    let filterLabel: string | null = filter ? formatDimensionValue(filter.dimension, filter.value) : null;
    if (filter && filterNeedsLabel) {
        filterLabel = filterLabelValues ? (filterLabelValues.find((v) => v.id === filter.value)?.label ?? filter.value) : null;
    }

    return (
        <div className="flex items-center gap-2">
            {(breakdownDimension || filter) && (
                <div className="px-1">
                    <LinkButton
                        tone="accent"
                        size="sm"
                        onClick={() => {
                            if (breakdownDimension) {
                                track('billing:usage_update', { change: 'group_clear', metric });
                                onSetBreakdown(null);
                            }
                            if (filter) {
                                onClearFilter();
                            }
                            // Clear unmounts itself, which would drop keyboard focus to the page.
                            groupTriggerRef.current?.focus();
                        }}
                    >
                        Clear
                    </LinkButton>
                </div>
            )}
            <FilterMenu
                mode="single"
                label="Group"
                trigger={
                    <FilterTrigger
                        ref={groupTriggerRef}
                        label="Group"
                        count={breakdownDimension ? 1 : 0}
                        selectedLabel={breakdownDimension ? DIMENSION_LABELS[breakdownDimension] : null}
                        title="Group this metric by a dimension"
                    />
                }
                open={groupOpen}
                onOpenChange={setGroupOpen}
                align="end"
                options={dimensions.map((d) => ({ value: d, label: DIMENSION_LABELS[d] }))}
                value={breakdownDimension}
                onValueChange={(value) => {
                    if (value === null) {
                        track('billing:usage_update', { change: 'group_clear', metric });
                        onSetBreakdown(null);
                        return;
                    }
                    const dimension = value as AnyBreakdownDimension;
                    track('billing:usage_update', { change: 'group', metric, dimension });
                    onSetBreakdown(dimension);
                }}
            />
            <FilterNavMenu
                trigger={
                    <FilterTrigger
                        label={filter ? DIMENSION_LABELS[filter.dimension] : 'Filter'}
                        count={filter ? 1 : 0}
                        selectedLabel={filterLabel}
                        title="Filter this metric to a single value"
                    />
                }
                open={filterOpen}
                onOpenChange={(next) => {
                    setFilterOpen(next);
                    if (next) {
                        track('billing:filter_button_click', { metric });
                        prefetchValues(dimensions);
                    }
                }}
                align="end"
                items={dimensions.map((d) => ({ value: d, label: DIMENSION_LABELS[d], selectedCount: filter?.dimension === d ? 1 : 0 }))}
                renderPane={(value, paneProps) => {
                    const dimension = value as AnyBreakdownDimension;
                    return (
                        <DimensionValueMenu
                            {...paneProps}
                            metric={metric}
                            env={env}
                            timeframe={timeframe}
                            dimension={dimension}
                            value={filter?.dimension === dimension ? filter.value : null}
                            onValueChange={(next) => {
                                if (next === null) {
                                    onClearFilter();
                                } else {
                                    onApplyFilter(dimension, next);
                                }
                                setFilterOpen(false);
                            }}
                        />
                    );
                }}
            />
        </div>
    );
};

type DimensionValueMenuProps = FilterNavMenuPaneProps &
    UsageQuery & {
        dimension: AnyBreakdownDimension;
        value: string | null;
        onValueChange: (value: string | null) => void;
    };

const DimensionValueMenu: React.FC<DimensionValueMenuProps> = ({ metric, env, timeframe, dimension, value, onValueChange, ...paneProps }) => {
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebouncedValue(search.trim(), 300);
    const query = useApiGetBillingUsageTopDimensionValues(env, metric, dimension, timeframe, debouncedSearch, { enabled: true });
    const options = (query.data?.pages.flatMap((p) => p.data.values) ?? []).map((v) => ({ value: v.id, label: formatDimensionValue(dimension, v.label) }));
    const searchable = isSearchableDimension(dimension);
    const label = DIMENSION_LABELS[dimension];
    const searchPending = query.isPlaceholderData || search.trim() !== debouncedSearch;

    return (
        <FilterMenu
            {...paneProps}
            mode="single"
            label={label}
            options={searchPending ? [] : options}
            value={value}
            onValueChange={onValueChange}
            searchable={searchable}
            searchPlaceholder={`Search ${label.toLowerCase()}…`}
            onSearchChange={setSearch}
            loading={query.isLoading || searchPending}
            error={query.isError}
            onRetry={() => void query.refetch()}
            hasMore={query.hasNextPage}
            loadingMore={query.isFetchingNextPage}
            onLoadMore={() => void query.fetchNextPage()}
        />
    );
};
