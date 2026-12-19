import { ArrowUpRight, Info } from 'lucide-react';
import { parseAsBoolean, useQueryState } from 'nuqs';
import { useMemo } from 'react';

import { Alert, AlertActions, AlertButton, AlertDescription, AlertTitle } from '@nangohq/design-system';

import { CriticalErrorAlert } from '@/components/patterns/CriticalErrorAlert';
import { Switch } from '@/components/ui/Switch';
import { useApiGetBillingPeriodCosts, useApiGetBillingUsage, useApiGetProjectedCosts, useCurrentPlan } from '@/hooks/usePlan';
import { useStore } from '@/store';
import { track } from '@/utils/analytics';
import { billedUsageMetrics, LEGACY_USAGE_METRICS, NEW_PRICING_NEW_METRICS, S26_USAGE_METRICS, showsNewPricingIntro } from '@/utils/usage';
import { hasMonthlySpend, isLegacyPlan } from '../planVisibility';
import { buildProjectedCharges, buildUsageRowCharges } from '../usageCharges';
import { usePlanTransition } from '../usePlanTransition';
import { useSelectedMonth } from '../useSelectedMonth';
import { FreeUsage } from './FreeUsage';
import { InvoicesLink } from './InvoicesLink';
import { MonthSelector } from './MonthSelector';
import { USAGE_METRIC_LABELS } from './usageMetrics';
import { UsageTable } from './UsageTable';

import type { UsageTableRow } from './UsageTable';
import type { UsageMetric } from '@nangohq/types';

const showLegacyParam = parseAsBoolean.withDefault(false).withOptions({ history: 'replace' });

export const Usage: React.FC<{ showInvoicesLink: boolean }> = ({ showInvoicesLink }) => {
    const env = useStore((state) => state.env);
    const { selectedMonth, isCurrentMonth } = useSelectedMonth();
    const { data: environmentData } = useCurrentPlan(env);
    const plan = environmentData?.plan;
    const isFree = plan?.name === 'free';
    const [showLegacy, setShowLegacy] = useQueryState('legacyMetrics', showLegacyParam);
    const transition = usePlanTransition();
    const isMigrating = transition !== null;
    const metrics = billedUsageMetrics(plan, isMigrating);
    const showsIntro = showsNewPricingIntro(plan);
    const isNewMetric = (metric: UsageMetric) => showsIntro && NEW_PRICING_NEW_METRICS.includes(metric);

    // Calculate timeframe for the selected month
    const timeframe = useMemo(() => monthTimeframe(selectedMonth, 0), [selectedMonth]);

    // Free renders <FreeUsage/> (which fetches its own ClickHouse data), so skip this query for
    // Free — it would double-fetch. Gate on `plan` being resolved too: until it loads `isFree` is
    // false, so a bare `!isFree` would fire one request (and can briefly hit Orb) before we know
    // the plan. Paid accounts have `plan` cached from the app shell, so this adds no real delay.
    // avgPerDay: connections/records come back as the concurrent daily count rather than the
    // billing running-average, matching what each row's drill-in chart also requests.
    const { data: usage, isLoading, error: usageError } = useApiGetBillingUsage(env, timeframe, { avgPerDay: true, enabled: plan != null && !isFree });

    const orbChargesEnabled = hasMonthlySpend(plan);
    const {
        data: periodCosts,
        isPending: costsPending,
        isError: costsError
    } = useApiGetBillingPeriodCosts(env, plan, { enabled: orbChargesEnabled, ...(isCurrentMonth ? {} : { timeframe }) });
    const chargeArgs = { enabled: orbChargesEnabled, isPending: costsPending, isError: costsError, data: periodCosts };
    const orbCharges = buildUsageRowCharges(chargeArgs);
    const orbCurrentPlanCharges = buildUsageRowCharges({ ...chargeArgs, unpriced: 'dash' });

    const { data: projected, isPending: projectedPending, isError: projectedError } = useApiGetProjectedCosts(env, timeframe, { enabled: isMigrating });
    const projectedCharges = buildProjectedCharges({ enabled: isMigrating, isPending: projectedPending, isError: projectedError, data: projected });

    // Orb reports no per-metric costs for a plan `isSpendPlan` excludes, so there is no column to
    // compare against and both tables drop it.
    const comparing = isMigrating && orbChargesEnabled && showLegacy;
    const projectedNote = 'Estimated amount based on new rates.';

    if (usageError) {
        return (
            <div className="w-full flex flex-col gap-6">
                {showInvoicesLink && (
                    <div className="flex justify-end">
                        <InvoicesLink />
                    </div>
                )}
                <CriticalErrorAlert message="Error loading usage" />
            </div>
        );
    }

    // Free accounts get the caps view (usage against plan limits, with the same drill-in). Capped
    // metrics live only on the Free plan; paid/legacy keep the current charts-only view below.
    if (isFree) {
        return (
            <div className="w-full flex flex-col gap-4">
                <FreeUsage metrics={metrics} isNewMetric={isNewMetric} />
                {showsIntro && <NewPricingNote isFree />}
            </div>
        );
    }

    const isLegacy = isLegacyPlan(plan);
    // Paid/legacy plans are uncapped (only `freePlan` sets real limits in `plans/definitions.ts`).
    const rowFor = (metric: UsageMetric, extra: Partial<UsageTableRow> = {}): UsageTableRow => ({
        metric,
        label: USAGE_METRIC_LABELS[metric],
        usage: usage?.data.usage[metric]?.total ?? 0,
        limit: null,
        capsLoading: isLoading,
        data: usage?.data.usage[metric],
        isNew: isNewMetric(metric),
        ...extra
    });

    const charges = isMigrating ? projectedCharges : orbCharges;

    const legacyOnlyMetrics = LEGACY_USAGE_METRICS.filter((metric) => !S26_USAGE_METRICS.includes(metric));
    const rows: UsageTableRow[] = isMigrating
        ? metrics.map((metric) =>
              rowFor(metric, {
                  charge: projectedCharges?.(metric),
                  ...(orbCurrentPlanCharges ? { currentPlanCharge: orbCurrentPlanCharges(metric) } : {})
              })
          )
        : metrics.map((metric) => rowFor(metric));

    // No `charge`: Pay-as-you-go does not price these meters, so that column states nothing.
    const legacyRows: UsageTableRow[] = legacyOnlyMetrics.map((metric) =>
        rowFor(metric, orbCurrentPlanCharges ? { currentPlanCharge: orbCurrentPlanCharges(metric) } : {})
    );
    return (
        <div className="w-full flex flex-col gap-4">
            {/* Migrating accounts already have the transition banner. */}
            {isLegacy && !isMigrating && (
                <Alert variant="info">
                    <Info />
                    <AlertTitle>Legacy plan</AlertTitle>
                    <AlertDescription>
                        Legacy plans have different usage metrics.
                        {usage?.data.customer.portalUrl && ' You can see your usage in your billing portal.'}
                    </AlertDescription>
                    {usage?.data.customer.portalUrl && (
                        <AlertActions>
                            <AlertButton asChild size="sm">
                                <a
                                    href={usage.data.customer.portalUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => track('billing:portal_link_click', {})}
                                >
                                    View billing portal
                                    <ArrowUpRight />
                                </a>
                            </AlertButton>
                        </AlertActions>
                    )}
                </Alert>
            )}

            <div className="flex justify-between items-center">
                <span className="text-text-strong text-body-medium-medium">Usage</span>
                <div className="flex items-center gap-4">
                    {showInvoicesLink && <InvoicesLink />}
                    <MonthSelector />
                </div>
            </div>

            <UsageTable
                rows={rows}
                isLoading={isLoading}
                env={env}
                timeframe={timeframe}
                chartMode="daily"
                variant={comparing ? 'comparison' : charges ? 'charges' : 'usage'}
                charges={charges}
                currentPlanTitle={transition?.fromTitle}
                {...(comparing
                    ? {
                          rightmostTooltip: transition ? `Plan active until ${transition.at}.` : undefined,
                          extraTooltip: projectedNote
                      }
                    : isMigrating && charges
                      ? { rightmostHeader: 'Pay-as-you-go plan', rightmostTooltip: projectedNote }
                      : {})}
            />

            {showsIntro && <NewPricingNote isFree={false} />}

            {isMigrating && (
                <div className="flex items-center gap-2 px-1">
                    <Switch
                        id="legacy-metrics"
                        checked={showLegacy}
                        onCheckedChange={(checked) => {
                            void setShowLegacy(checked);
                            track('billing:usage_update', { change: 'legacy_metrics', is_legacy_metrics_shown: checked });
                        }}
                    />
                    <label htmlFor="legacy-metrics" className="cursor-pointer text-text-secondary text-body-small-regular">
                        Show legacy billing metrics
                    </label>
                </div>
            )}

            {isMigrating && showLegacy && (
                <UsageTable
                    rows={legacyRows}
                    isLoading={isLoading}
                    env={env}
                    timeframe={timeframe}
                    chartMode="daily"
                    variant={comparing ? 'comparison' : 'usage'}
                    currentPlanTitle={transition?.fromTitle}
                    legacy
                />
            )}

            {comparing && (
                <Alert variant="info">
                    <Info />
                    <AlertDescription>
                        Your current plan includes an allowance in its base fee, so you&apos;re charged only for usage beyond it. Pay-as-you-go has no
                        allowance.
                    </AlertDescription>
                </Alert>
            )}
        </div>
    );
};

const NewPricingNote: React.FC<{ isFree: boolean }> = ({ isFree }) => {
    const change = isFree ? 'get their own limits from January 1' : 'now have their own price';
    const sentence = `Tool calls, proxy requests and webhook forwards ${change}, and compute and data transfer count syncs only.`;
    return (
        <p className="flex items-start gap-2 px-1 text-text-secondary type-text-regular-sm">
            <Info className="size-4 shrink-0 mt-0.5" />
            <span>
                {sentence}{' '}
                <a
                    href="https://nango.dev/pricing"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-text-brand font-medium"
                >
                    What changed
                    <ArrowUpRight className="size-3.5" />
                </a>
            </span>
        </p>
    );
};

function monthTimeframe(month: Date, offset: number): { start: string; end: string } {
    const start = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset, 1));
    const end = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset + 1, 1));
    return { start: start.toISOString(), end: end.toISOString() };
}
