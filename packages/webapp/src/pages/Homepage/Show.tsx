import { ArrowRight, ArrowUpRight, BarChart3, CircleAlert } from 'lucide-react';
import { useLayoutEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, Navigate, useParams } from 'react-router-dom';

import { Button, LinkButton } from '@nangohq/design-system';

import { EmptyState } from '@/components/ui/EmptyState';
import { useIsDevToolsEnabled } from '@/features/DevToolPanel';
import { buildScenarioHistogram, useMetricsScenario, useMetricsScenarioStore, useSuccessColorOverride } from '@/features/metricsScenarios';
import { MetricsScenarioSwitcher } from '@/features/MetricsScenarioSwitcher';
import { usePostInsights } from '@/hooks/useLogs';
import DashboardLayout from '@/layout/DashboardLayout';
import { darkModeSelector, useThemeStore } from '@/lib/theme';
import { useStore } from '@/store';
import { globalEnv } from '@/utils/env';
import { cn } from '@/utils/utils';
import { MetricsCard } from './components/MetricsCard';
import { MetricsCardSkeleton } from './components/MetricsCardSkeleton';
import { SetupSection } from './components/SetupSection';
import { fillDays, getFeatures, gridOrder, rangeEnd, rangeStart, summarize } from './metrics';

import type { MetricsFeatureKey } from './metrics';

const docsUrl = 'https://nango.dev/docs';

export const Homepage: React.FC = () => {
    const env = useStore((state) => state.env);

    if (!globalEnv.features.logs) {
        return (
            <MetricsLayout>
                <div className="rounded-ds-md border-ds-hairline border-border-default bg-surface-panel">
                    <EmptyState
                        icon={<BarChart3 />}
                        title="Logs not configured"
                        description="Configure logs to see execution metrics in your dashboard."
                        actions={
                            <LinkButton asChild tone="neutral" size="sm">
                                <Link to="https://nango.dev/docs/guides/platform/self-hosting/self-managed#logs" target="_blank" rel="noreferrer">
                                    Read the instructions <ArrowUpRight />
                                </Link>
                            </LinkButton>
                        }
                        className="py-12"
                    />
                </div>
            </MetricsLayout>
        );
    }

    return <Metrics env={env} />;
};

const MetricsLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const devToolsEnabled = useIsDevToolsEnabled();
    const successColor = useSuccessColorOverride(useThemeStore(darkModeSelector));
    const colorOverride = devToolsEnabled && successColor ? ({ '--color-chart-status-success': successColor } as React.CSSProperties) : undefined;
    return (
        <DashboardLayout
            actions={
                <div className="flex items-center gap-2">
                    {devToolsEnabled && <MetricsScenarioSwitcher />}
                    <span className="type-text-regular-sm text-text-secondary">Last 14 days · UTC</span>
                </div>
            }
        >
            <Helmet>
                <title>Metrics - Nango</title>
            </Helmet>
            <div className="flex flex-col gap-4" style={colorOverride}>
                {children}
            </div>
        </DashboardLayout>
    );
};

const Metrics: React.FC<{ env: string }> = ({ env }) => {
    const features = useMemo(() => getFeatures(env).filter((feature) => !feature.requiresScripts || globalEnv.features.scripts), [env]);
    const devToolsEnabled = useIsDevToolsEnabled();
    const storedScenario = useMetricsScenario();
    const scenario = devToolsEnabled ? storedScenario : null;
    const insights = usePostInsights(
        env,
        features.map((feature) => feature.insightsType),
        { enabled: !scenario }
    );
    const [expanded, setExpanded] = useState<MetricsFeatureKey | null>(null);
    const { metric } = useParams();
    const expandVariant = useMetricsScenarioStore((s) => s.expandVariant);
    const opensDetail = devToolsEnabled && expandVariant === 'detail';
    useLayoutEffect(() => {
        if (expanded) {
            document.querySelector(`[data-metrics-card="${expanded}"]`)?.scrollIntoView({ block: 'nearest' });
        }
    }, [expanded]);

    const now = new Date();
    const loading = scenario ? scenario.state === 'loading' : insights.loading;
    const error = scenario ? scenario.state === 'error' : insights.error;
    const histograms = scenario ? features.map((feature) => buildScenarioHistogram(scenario, feature.insightsType, now)) : insights.histograms;
    const refetch = insights.refetch;
    const range = { from: rangeStart(now), to: rangeEnd(now) };
    const cards = features.map((feature, i) => {
        const days = fillDays(histograms[i] ?? [], now);
        return { feature, days, summary: summarize(days) };
    });
    const withData = cards.filter((card) => card.summary.total > 0);
    const withoutData = cards.filter((card) => card.summary.total === 0).map((card) => card.feature);
    const setupFeatures = withoutData.filter((feature) => feature.key !== 'authorizations');

    if (loading) {
        return (
            <MetricsLayout>
                <div className="grid grid-cols-2 gap-4" aria-busy>
                    {Array.from({ length: 6 }, (_, i) => (
                        <MetricsCardSkeleton key={i} />
                    ))}
                </div>
            </MetricsLayout>
        );
    }

    if (error) {
        return (
            <MetricsLayout>
                <div className="rounded-ds-md border-ds-hairline border-border-default bg-surface-panel">
                    <EmptyState
                        icon={<CircleAlert />}
                        title="Couldn't load metrics"
                        description="Something went wrong while loading the last 14 days. Your syncs, tools and connections aren't affected."
                        actions={
                            <div className="flex items-center gap-4">
                                <Button size="sm" onClick={() => void refetch()}>
                                    Try again
                                </Button>
                                <LinkButton asChild tone="neutral" size="sm">
                                    <Link to={`/${env}/logs`}>
                                        Open Logs <ArrowRight />
                                    </Link>
                                </LinkButton>
                            </div>
                        }
                        className="py-12"
                    />
                </div>
            </MetricsLayout>
        );
    }

    if (metric) {
        const detailCard = cards.find((card) => card.feature.key === metric);
        if (!detailCard) {
            return <Navigate to={`/${env}`} replace />;
        }
        return (
            <MetricsLayout>
                <MetricsCard env={env} range={range} view="expanded" backHref={`/${env}`} {...detailCard} />
            </MetricsLayout>
        );
    }

    if (withData.length === 0) {
        return (
            <MetricsLayout>
                <div className="rounded-ds-md border-ds-hairline border-border-default bg-surface-panel">
                    <EmptyState
                        icon={<BarChart3 />}
                        title="No activity yet"
                        description="Graphs show up here once this environment runs syncs, tool calls, proxy requests, webhooks or authorizations."
                        actions={
                            <div className="flex items-center gap-4">
                                {env === 'dev' && (
                                    <Button asChild size="sm">
                                        <Link to="/dev/getting-started">
                                            Get started <ArrowRight />
                                        </Link>
                                    </Button>
                                )}
                                <LinkButton asChild tone="neutral" size="sm">
                                    <Link to={docsUrl} target="_blank" rel="noreferrer">
                                        Read the docs <ArrowUpRight />
                                    </Link>
                                </LinkButton>
                            </div>
                        }
                        className="py-12"
                    />
                </div>
            </MetricsLayout>
        );
    }

    const [onlyCard] = withData;
    if (withData.length === 1 && onlyCard) {
        return (
            <MetricsLayout>
                <MetricsCard env={env} range={range} view="expanded" {...onlyCard} />
                <SetupSection features={setupFeatures} />
            </MetricsLayout>
        );
    }

    return (
        <MetricsLayout>
            <div className="grid grid-cols-2 gap-4">
                {gridOrder(withData, (card) => card.feature.key === expanded).map((card) => {
                    if (withData.length === 2) {
                        return <MetricsCard key={card.feature.key} env={env} range={range} view="two-up" {...card} />;
                    }
                    const isExpanded = card.feature.key === expanded;
                    return (
                        <div key={card.feature.key} data-metrics-card={card.feature.key} className={cn('min-w-0 scroll-mt-4', isExpanded && 'col-span-2')}>
                            <MetricsCard
                                env={env}
                                range={range}
                                view={isExpanded ? 'expanded' : 'compact'}
                                detailHref={opensDetail ? `/${env}/metrics/${card.feature.key}` : undefined}
                                onToggleExpand={opensDetail ? undefined : () => setExpanded(isExpanded ? null : card.feature.key)}
                                {...card}
                            />
                        </div>
                    );
                })}
            </div>
            <SetupSection features={setupFeatures} />
        </MetricsLayout>
    );
};
