import { ChevronDown } from 'lucide-react';

import { Badge } from '@nangohq/design-system';

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/Collapsible';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatMetricPair, formatMetricUsage, formatMetricUsageExact, getUsageState, getUsageStateTextColor } from '@/utils/usage';
import { cn } from '@/utils/utils';
import { UsageBar } from './UsageBar';
import { UsageChartCard } from './UsageChartCard';

import type { UsageRowCharge } from '../usageCharges';
import type { ApiBillingUsageMetric, UsageMetric } from '@nangohq/types';

export type UsageRowVariant = 'caps' | 'usage' | 'charges' | 'comparison';

// Tailwind only generates classes it sees in source. This helper must return whole strings.
export function usageTableGrid(variant: UsageRowVariant, planNamedCharges = false): string {
    // A row's `px-6` shrinks its first and last subgrid tracks. The last column is 44px so the 20px chevron survives that.
    if (variant === 'caps') {
        return 'grid grid-cols-[minmax(0,2fr)_minmax(112px,max-content)_minmax(0,2fr)_124px_44px] gap-x-4';
    }
    if (variant === 'comparison') {
        return 'grid grid-cols-[minmax(0,3fr)_minmax(0,1fr)_180px_180px_44px] gap-x-4';
    }
    if (planNamedCharges) {
        return 'grid grid-cols-[minmax(0,3fr)_minmax(0,1fr)_180px_44px] gap-x-4';
    }
    return 'grid grid-cols-[minmax(0,3fr)_minmax(0,1fr)_124px_44px] gap-x-4';
}

/** Maps a row onto the table's columns. Drop it from any wrapper in between and that row's cells stop lining up. */
export const usageRowCells = 'col-span-full grid grid-cols-subgrid';

interface UsageRowProps {
    metric: UsageMetric;
    label: string;
    isNew?: boolean | undefined;
    /** Current-period usage. For Free, the live gauge (plans/usage) against the plan cap; for paid,
     *  the billing series total (there's no cap to gauge against). */
    usage: number;
    /** Plan limit, or `null` when the plan is uncapped (every paid/legacy plan today). */
    limit: number | null;
    /** The usage figure is still loading — show a placeholder instead of a bogus 0 / —. */
    capsLoading?: boolean;
    /** Selected-month series for the drill-in chart. */
    data?: ApiBillingUsageMetric;
    isLoading: boolean;
    env: string;
    timeframe: { start: string; end: string };
    /** Controlled expand state — the parent persists it in the URL so it survives navigation. */
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    /** 'cumulative' for Free (progress toward the cap), 'daily' for paid. */
    chartMode: 'daily' | 'cumulative';
    variant: UsageRowVariant;
    charge?: UsageRowCharge;
    currentPlanCharge?: UsageRowCharge;
}

/**
 * One metric row in the usage table: the collapsed row is the gauge (used / limit, a progress bar,
 * and % of limit / "Limit reached" — or just the usage total when uncapped), and expanding it
 * reveals the existing trend + dimension-breakdown drill-in for the month selected in the table header.
 */
export const UsageRow: React.FC<UsageRowProps> = ({
    metric,
    label,
    isNew,
    usage,
    limit,
    capsLoading,
    data,
    isLoading,
    env,
    timeframe,
    open,
    onOpenChange,
    chartMode,
    variant,
    charge,
    currentPlanCharge
}) => {
    const state = getUsageState(usage, limit);
    const percent = limit ? Math.round((usage / limit) * 100) : null;
    const showLimits = variant === 'caps';
    const figures = showLimits && limit != null ? formatMetricPair(metric, usage, limit) : { usage: formatMetricUsage(metric, usage), limit: null };
    const exactFigure = formatMetricUsageExact(metric, usage) + (figures.limit != null ? ` / ${figures.limit}` : '');
    // The charge and usage queries resolve independently.
    const isPending = variant === 'charges' || variant === 'comparison' ? charge?.pending : capsLoading;

    return (
        <Collapsible
            open={open}
            onOpenChange={onOpenChange}
            className={cn(usageRowCells, 'border-b border-border-muted last:border-b-0 data-[state=open]:bg-surface-panel')}
        >
            <CollapsibleTrigger
                className={cn(
                    usageRowCells,
                    'group items-center text-left py-4 px-6 transition-colors data-[state=closed]:hover:bg-surface-panel data-[state=open]:border-b data-[state=open]:border-border-muted'
                )}
            >
                <div className="flex items-center gap-2 min-w-0">
                    <span className="text-text-default type-text-regular-sm truncate min-w-0">{label}</span>
                    {isNew && <Badge variant="brand">New</Badge>}
                </div>
                {variant === 'usage' ? (
                    <div />
                ) : capsLoading ? (
                    // Matches the caps column's 112px floor, so a month switch doesn't resize the column.
                    <Skeleton className="h-5 w-28" />
                ) : (
                    <span className="text-text-default type-text-regular-sm truncate" title={exactFigure}>
                        {figures.usage}
                        {figures.limit != null && <span className="text-text-muted"> / {figures.limit}</span>}
                    </span>
                )}
                {showLimits && <div>{limit != null && !capsLoading && <UsageBar usage={usage} limit={limit} className="max-w-[200px]" />}</div>}
                {/* A dash means unpriced. Blank means this row has no applicable figure. */}
                {variant === 'comparison' &&
                    (currentPlanCharge?.pending ? (
                        <Skeleton className="h-4 w-12" />
                    ) : (
                        <div className="text-text-default type-text-regular-sm">{currentPlanCharge ? (currentPlanCharge.formatted ?? '—') : ''}</div>
                    ))}
                {isPending ? (
                    <Skeleton className="h-4 w-12" />
                ) : showLimits ? (
                    <div className={cn('type-text-regular-sm', getUsageStateTextColor(state))}>
                        {limit == null ? '—' : state === 'over' ? 'Limit reached' : `${percent}%`}
                    </div>
                ) : variant === 'usage' ? (
                    <div className="text-text-default type-text-regular-sm" title={formatMetricUsageExact(metric, usage)}>
                        {figures.usage}
                    </div>
                ) : (
                    // On an uncapped plan a charge is what was billed, not a threshold crossed.
                    <div className="text-text-default type-text-regular-sm">{charge ? (charge.formatted ?? '—') : ''}</div>
                )}
                <ChevronDown className="size-5 text-text-muted transition-transform group-data-[state=open]:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent className="col-span-full">
                <UsageChartCard
                    metric={metric}
                    data={data}
                    isLoading={isLoading}
                    env={env}
                    timeframe={timeframe}
                    hideHeader
                    capLine={limit ?? undefined}
                    chartMode={chartMode}
                    avgPerDay
                />
            </CollapsibleContent>
        </Collapsible>
    );
};
