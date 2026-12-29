import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, Rectangle, ReferenceLine, XAxis, YAxis } from 'recharts';

import { ChartStaticLegend } from '@/components/patterns/chart/ChartLegend';
import { ChartContainer, ChartTooltip } from '@/components/ui/Chart';
import { getLogsUrl } from '@/utils/logs';
import { formatQuantity } from '@/utils/utils';
import { dayEnd, formatCount, formatDay, formatLongDay, statusLabels, yAxisMax } from '../metrics';

import type { MetricsDay, MetricsStatus } from '../metrics';
import type { ChartConfig } from '@/components/ui/Chart';
import type { SearchOperationsType } from '@nangohq/types';
import type { RectangleProps } from 'recharts';

const statusColors: Record<MetricsStatus, string> = {
    success: 'var(--color-chart-status-success)',
    failed: 'var(--color-chart-status-failure)',
    timeout: 'var(--color-chart-status-timeout)',
    cancelled: 'var(--color-chart-status-cancelled)',
    running: 'var(--color-chart-status-running)',
    waiting: 'var(--color-chart-status-waiting)'
};

const labelOverflow = 7;
const yAxisWidth = 40;
const minSegmentPx = 2;
const barGapPx = 6;

interface MetricsChartProps {
    env: string;
    days: MetricsDay[];
    statuses: MetricsStatus[];
    logsType: SearchOperationsType;
    height: number;
    showLegend: boolean;
}

export const MetricsChart: React.FC<MetricsChartProps> = ({ env, days, statuses, logsType, height, showLegend }) => {
    const navigate = useNavigate();
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const max = yAxisMax(Math.max(...days.map((day) => day.total)));

    const { rows, config } = useMemo(() => {
        return {
            rows: days.map((day) => ({ key: day.key, date: day.date, top: [...statuses].reverse().find((status) => day.counts[status] > 0), ...day.counts })),
            config: Object.fromEntries(statuses.map((status) => [status, { label: statusLabels[status], color: statusColors[status] }])) satisfies ChartConfig
        };
    }, [days, statuses]);

    const firstDay = days.at(0);
    const lastDay = days.at(-1);
    const dayUrl = (day: MetricsDay) => getLogsUrl({ env, types: logsType, from: day.date, to: dayEnd(day.date) });

    return (
        <div className="flex flex-col gap-2">
            <div className="relative">
                <ChartContainer
                    config={config}
                    className="aspect-auto w-full [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-chart-cursor"
                    style={{ height: height + labelOverflow * 2 }}
                >
                    <BarChart
                        data={rows}
                        barCategoryGap={0}
                        margin={{ top: labelOverflow, right: 0, bottom: labelOverflow, left: 0 }}
                        onClick={(state) => {
                            const day = typeof state?.activeTooltipIndex === 'number' ? days[state.activeTooltipIndex] : undefined;
                            if (day && day.total > 0) {
                                void navigate(dayUrl(day));
                            }
                        }}
                        onMouseMove={(state) => setHoveredIndex(typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : null)}
                        onMouseLeave={() => setHoveredIndex(null)}
                        style={{ cursor: hoveredIndex !== null && (days[hoveredIndex]?.total ?? 0) > 0 ? 'pointer' : 'default' }}
                    >
                        <XAxis dataKey="key" hide />
                        <YAxis
                            domain={[0, max]}
                            ticks={[0, max / 2, max]}
                            interval={0}
                            width={yAxisWidth}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(value: number) => formatQuantity(value)}
                            tick={{ fontSize: 12 }}
                        />
                        <ReferenceLine y={max} className="stroke-border-muted" />
                        <ReferenceLine y={max / 2} strokeDasharray="3 3" className="stroke-border-muted" />
                        <ReferenceLine y={0} className="stroke-border-muted" />
                        <ChartTooltip isAnimationActive={false} content={<MetricsTooltip statuses={statuses} />} />
                        {statuses.map((status) => (
                            <Bar
                                key={status}
                                dataKey={status}
                                stackId="day"
                                fill={`var(--color-${status})`}
                                isAnimationActive={false}
                                minPointSize={(_, index) => (rows[index]?.[status] ? minSegmentPx : 0)}
                                shape={(props: unknown) => {
                                    const rect = props as RectangleProps & { index: number; x: number; width: number };
                                    const count = rows.length;
                                    return (
                                        <Rectangle
                                            {...rect}
                                            x={rect.x + (barGapPx * rect.index) / count}
                                            width={Math.max(0, rect.width - (barGapPx * (count - 1)) / count)}
                                            radius={rows[rect.index]?.top === status ? [2, 2, 0, 0] : 0}
                                        />
                                    );
                                }}
                            />
                        ))}
                    </BarChart>
                </ChartContainer>
                <div
                    className="pointer-events-none absolute right-0 grid grid-cols-14"
                    style={{ left: yAxisWidth, top: labelOverflow, height }}
                    aria-label="Days"
                    role="list"
                >
                    {days.map((day) =>
                        day.total > 0 ? (
                            <span key={day.key} role="listitem" className="flex">
                                <Link
                                    to={dayUrl(day)}
                                    className="focus-default flex-1 rounded-ds-xs"
                                    aria-label={`${formatDay(day.date)}: ${statuses
                                        .filter((status) => day.counts[status] > 0)
                                        .map((status) => `${formatCount(day.counts[status])} ${statusLabels[status].toLowerCase()}`)
                                        .join(', ')}. Open in Logs`}
                                />
                            </span>
                        ) : (
                            <span key={day.key} role="listitem" />
                        )
                    )}
                </div>
            </div>
            <div className="flex flex-col gap-2.5" style={{ paddingLeft: yAxisWidth }}>
                <div className="flex justify-between type-text-regular-xs text-text-muted">
                    <span>{firstDay && formatDay(firstDay.date)}</span>
                    <span>{lastDay && formatDay(lastDay.date)}</span>
                </div>
                {showLegend && (
                    <div className="flex justify-center [&>*]:min-w-0 [&>*]:justify-center">
                        <ChartStaticLegend
                            series={statuses
                                .filter((status) => days.some((day) => day.counts[status] > 0))
                                .map((status) => ({ key: status, label: statusLabels[status], color: statusColors[status] }))}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};

const MetricsTooltip: React.FC<{
    statuses: MetricsStatus[];
    active?: boolean;
    payload?: { payload?: { date?: Date } & Partial<Record<MetricsStatus, number>> }[];
}> = ({ statuses, active, payload }) => {
    const row = payload?.[0]?.payload;
    if (!active || !row?.date) {
        return null;
    }
    const visible = statuses.filter((status) => (row[status] ?? 0) > 0);
    return (
        <div className="flex min-w-44 flex-col gap-1.5 rounded-ds-sm border border-border-muted bg-surface-panel px-2.5 py-2 shadow-md">
            <span className="type-text-medium-sm text-text-strong">{formatLongDay(row.date)}</span>
            {visible.length === 0 && <span className="type-text-regular-sm text-text-secondary">No activity</span>}
            {visible.map((status) => (
                <div key={status} className="flex items-center gap-2 type-label-lg">
                    <span className="size-3 shrink-0 rounded-[2px]" style={{ backgroundColor: statusColors[status] }} aria-hidden />
                    <span className="flex-1 text-text-default">{statusLabels[status]}</span>
                    <span className="text-text-secondary tabular-nums">{formatCount(row[status] ?? 0)}</span>
                </div>
            ))}
        </div>
    );
};
