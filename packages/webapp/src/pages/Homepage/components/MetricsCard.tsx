import { ArrowLeft, ChevronRight, List, Maximize2, Minimize2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { TooltipIconButton } from '@/components/patterns/TooltipIconButton';
import { getLogsUrl } from '@/utils/logs';
import { cn } from '@/utils/utils';
import {
    failureStates,
    formatCount,
    formatCountWithUnit,
    formatDay,
    formatFailureLabel,
    formatFailureRate,
    formatSuccessRate,
    metricsDays,
    unitFor,
    visibleStatuses
} from '../metrics';
import { MetricsChart } from './MetricsChart';
import { StatTile } from './StatTile';

import type { MetricsDay, MetricsFeature, MetricsSummary } from '../metrics';

export type MetricsCardView = 'compact' | 'expanded' | 'two-up';

const chartHeights: Record<MetricsCardView, number> = { compact: 180, expanded: 260, 'two-up': 280 };

interface MetricsCardProps {
    env: string;
    feature: MetricsFeature;
    days: MetricsDay[];
    summary: MetricsSummary;
    range: { from: Date; to: Date };
    view: MetricsCardView;
    onToggleExpand?: () => void;
    detailHref?: string;
    backHref?: string;
}

export const MetricsCard: React.FC<MetricsCardProps> = ({ env, feature, days, summary, range, view, onToggleExpand, detailHref, backHref }) => {
    const rangeUrl = (states?: string) => getLogsUrl({ env, types: feature.logsType, states, from: range.from, to: range.to });
    const busiest = summary.busiestDay;
    const compact = view === 'compact';
    const dailyAverage = Math.round(summary.total / metricsDays);

    return (
        <section className="flex min-w-0 flex-col rounded-ds-sm border border-border-muted bg-surface-panel" aria-label={feature.title}>
            <header className="flex items-center justify-between gap-4 border-b border-border-muted px-6 py-3">
                <div className="flex min-w-0 items-center gap-3">
                    {backHref && (
                        <div className="-ml-2">
                            <TooltipIconButton asChild variant="ghost" size="sm" label="Back to all metrics">
                                <Link to={backHref}>
                                    <ArrowLeft />
                                </Link>
                            </TooltipIconButton>
                        </div>
                    )}
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <h2 className={cn(compact ? 'type-text-medium-sm' : 'type-heading-sm', 'text-text-strong')}>{feature.title}</h2>
                        {compact && (
                            <div className="flex items-center gap-2">
                                <span className="type-text-regular-sm text-text-secondary">{formatCount(summary.total)}</span>
                                <span className="type-text-regular-xs text-text-muted">{formatFailureLabel(summary)}</span>
                            </div>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-1">
                    <TooltipIconButton asChild variant="ghost" size="sm" label={`View ${feature.title} logs`} tooltip="View logs">
                        <Link to={rangeUrl()}>
                            <List />
                        </Link>
                    </TooltipIconButton>
                    {detailHref && (
                        <TooltipIconButton asChild variant="ghost" size="sm" label={`View ${feature.title} details`} tooltip="View details">
                            <Link to={detailHref}>
                                <ChevronRight />
                            </Link>
                        </TooltipIconButton>
                    )}
                    {onToggleExpand && (
                        <TooltipIconButton
                            variant="ghost"
                            size="sm"
                            label={view === 'expanded' ? `Collapse ${feature.title}` : `Expand ${feature.title}`}
                            tooltip={view === 'expanded' ? 'Collapse' : 'Expand'}
                            aria-expanded={view === 'expanded'}
                            onClick={onToggleExpand}
                        >
                            {view === 'expanded' ? <Minimize2 /> : <Maximize2 />}
                        </TooltipIconButton>
                    )}
                </div>
            </header>
            {view !== 'compact' && (
                <div className={cn('grid', view === 'two-up' ? 'grid-cols-2' : 'grid-cols-4')}>
                    <StatTile label={`Total ${feature.unit}`} value={formatCount(summary.total)} note={`Last ${metricsDays} days`} to={rangeUrl()} />
                    <StatTile
                        label="Succeeded"
                        value={formatCount(summary.counts.success)}
                        note={summary.finished > 0 ? `${formatSuccessRate(summary)} success rate` : 'Nothing finished yet'}
                        to={rangeUrl('success')}
                    />
                    <StatTile label="Failed" value={formatCount(summary.failures)} note={failedNote(summary)} to={rangeUrl(failureStates)} />
                    {feature.key === 'syncs' ? (
                        <StatTile label="Daily average" value={formatCount(dailyAverage)} note={`${unitFor(dailyAverage, feature.unit)} a day`} />
                    ) : (
                        <StatTile
                            label="Busiest day"
                            value={busiest ? formatDay(busiest.date) : '–'}
                            note={busiest ? formatCountWithUnit(busiest.total, feature.unit) : `No ${feature.unit}`}
                            to={
                                busiest
                                    ? getLogsUrl({ env, types: feature.logsType, from: busiest.date, to: new Date(busiest.date.getTime() + 86400 * 1000) })
                                    : undefined
                            }
                        />
                    )}
                </div>
            )}
            <div className="py-4 pl-4 pr-6">
                <MetricsChart
                    env={env}
                    days={days}
                    statuses={visibleStatuses(feature, summary)}
                    logsType={feature.logsType}
                    height={chartHeights[view]}
                    showLegend={view !== 'compact'}
                />
            </div>
        </section>
    );
};

function failedNote(summary: MetricsSummary): string {
    if (summary.finished === 0) {
        return 'Nothing finished yet';
    }
    const rate = `${formatFailureRate(summary)} failure rate`;
    return summary.counts.timeout > 0 ? `${rate} · ${formatCount(summary.counts.timeout)} timed out` : rate;
}
