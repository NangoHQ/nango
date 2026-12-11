import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { LocalStorageKeys } from '@/utils/local-storage';
import metricsSamples from './metricsSamples.json';

import type { InsightsHistogramEntry, PostInsights } from '@nangohq/types';

type InsightsType = PostInsights['Body']['type'];

interface Profile {
    perDay: number;
    failed?: number;
    timeout?: number;
    cancelled?: number;
    running?: number;
    waiting?: number;
    stoppedDaysAgo?: number;
    failingDaysAgo?: number;
    singleFailures?: number;
}

export interface MetricsScenario {
    id: string;
    label: string;
    state?: 'loading' | 'error';
    profiles: Partial<Record<InsightsType, Profile>>;
    /** Days as `daysAgo:success:failed:timeout:cancelled:running:waiting`, comma-separated. */
    series?: Partial<Record<InsightsType, string>>;
}

const syncs: Profile = { perDay: 230, failed: 0.02, timeout: 0.015, cancelled: 0.004, running: 4, waiting: 6 };
const tools: Profile = { perDay: 5, failed: 0.08, running: 1 };
const proxy: Profile = { perDay: 45, failed: 0.01 };
const webhooks: Profile = { perDay: 30 };
const forwards: Profile = { perDay: 30, failed: 0.02, failingDaysAgo: 2 };
const authorizations: Profile = { perDay: 3, failed: 0.1 };

// Shapes of real production accounts, with every count rescaled and rounded so none matches an account.
const samples: MetricsScenario[] = metricsSamples.map((sample) => ({
    id: sample.id,
    label: sample.label,
    profiles: {},
    series: sample.series as Partial<Record<InsightsType, string>>
}));

export const metricsScenarios: MetricsScenario[] = [
    ...samples,
    {
        id: 'every-status',
        label: 'Six charts, every status including waiting',
        profiles: { 'sync:run': syncs, tool: tools, proxy, 'webhook:incoming': webhooks, 'webhook:forward': forwards, 'auth:create_connection': authorizations }
    },
    {
        id: 'single-failure',
        label: 'Two charts, one failure in high volume',
        profiles: { proxy: { perDay: 12000, singleFailures: 1 }, 'sync:run': { perDay: 5000, singleFailures: 2 } }
    },
    { id: 'one-tools-small', label: 'One chart: tool calls, tiny volume', profiles: { tool: { perDay: 2, failed: 0.1 } } },
    { id: 'one-proxy-stopped', label: 'One chart: proxy, activity stopped', profiles: { proxy: { ...proxy, stoppedDaysAgo: 4 } } },
    { id: 'new-account', label: 'New account, no activity', profiles: {} },
    { id: 'loading', label: 'Loading', state: 'loading', profiles: {} },
    { id: 'error', label: "Couldn't load", state: 'error', profiles: {} }
];

function wobble(seed: number): number {
    return 0.75 + ((((Math.sin(seed * 12.9898) * 43758.5453) % 1) + 1) % 1) * 0.5;
}

function dayKey(now: Date, daysAgo: number): string {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo)).toISOString().slice(0, 10);
}

export function parseSeries(series: string, now: Date): InsightsHistogramEntry[] {
    return series.split(',').flatMap((day) => {
        const [daysAgo = NaN, success = 0, failed = 0, timeout = 0, cancelled = 0, running = 0, waiting = 0] = day.split(':').map(Number);
        if (Number.isNaN(daysAgo)) {
            return [];
        }
        return [
            {
                key: dayKey(now, daysAgo),
                total: success + failed + timeout + cancelled + running + waiting,
                success,
                failed,
                timeout,
                cancelled,
                running,
                waiting
            }
        ];
    });
}

export function buildScenarioHistogram(scenario: MetricsScenario, type: InsightsType, now: Date): InsightsHistogramEntry[] {
    const series = scenario.series?.[type];
    if (series) {
        return parseSeries(series, now);
    }
    const profile = scenario.profiles[type];
    if (!profile) {
        return [];
    }
    const entries: InsightsHistogramEntry[] = [];
    let failuresLeft = profile.singleFailures ?? 0;
    for (let daysAgo = 13; daysAgo >= 0; daysAgo--) {
        if (profile.stoppedDaysAgo !== undefined && daysAgo < profile.stoppedDaysAgo) {
            continue;
        }
        const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo));
        const volume = Math.max(1, Math.round(profile.perDay * wobble(daysAgo + type.length)));
        const failing = profile.failingDaysAgo !== undefined && daysAgo <= profile.failingDaysAgo;
        let failed = failing ? volume : Math.round(volume * (profile.failed ?? 0));
        if (failuresLeft > 0 && daysAgo === 6) {
            failed = failuresLeft;
            failuresLeft = 0;
        }
        const timeout = Math.round(volume * (profile.timeout ?? 0));
        const cancelled = Math.round(volume * (profile.cancelled ?? 0));
        const running = daysAgo === 0 ? (profile.running ?? 0) : 0;
        const waiting = daysAgo === 0 ? (profile.waiting ?? 0) : 0;
        const success = Math.max(0, volume - failed - timeout - cancelled);
        entries.push({
            key: date.toISOString().slice(0, 10),
            total: success + failed + timeout + cancelled + running + waiting,
            success,
            failed,
            timeout,
            cancelled,
            running,
            waiting
        });
    }
    return entries;
}

export type SuccessColorOption = 'design' | 'neutral' | 'green';

export const successColorOptions: { value: SuccessColorOption; label: string; light?: string; dark?: string }[] = [
    { value: 'design', label: 'Design' },
    { value: 'neutral', label: 'Neutral', light: '#d4d6da', dark: '#45474c' },
    { value: 'green', label: 'Green', light: '#8fd3b0', dark: '#3d8a66' }
];

export type StatusColorOption = 'design' | 'logs';

export const statusColorOptions: { value: StatusColorOption; label: string }[] = [
    { value: 'design', label: 'Design' },
    { value: 'logs', label: 'Logs' }
];

const logsStatusColors = {
    '--color-chart-status-failure': 'var(--color-icon-danger)',
    '--color-chart-status-timeout': 'var(--color-icon-warning)',
    '--color-chart-status-running': 'var(--color-icon-info)',
    '--color-chart-status-cancelled': 'var(--color-border-strong)',
    '--color-chart-status-waiting': 'var(--color-border-default)'
};

export type ExpandVariant = 'inline' | 'detail';

interface MetricsScenarioState {
    scenarioId: string | null;
    successColor: SuccessColorOption;
    statusColor: StatusColorOption;
    expandVariant: ExpandVariant;
    setScenario: (scenarioId: string | null) => void;
    setSuccessColor: (successColor: SuccessColorOption) => void;
    setStatusColor: (statusColor: StatusColorOption) => void;
    setExpandVariant: (expandVariant: ExpandVariant) => void;
}

export const useMetricsScenarioStore = create<MetricsScenarioState>()(
    persist(
        (set) => ({
            scenarioId: null,
            successColor: 'design',
            statusColor: 'design',
            expandVariant: 'inline',
            setScenario: (scenarioId) => set({ scenarioId }),
            setSuccessColor: (successColor) => set({ successColor }),
            setStatusColor: (statusColor) => set({ statusColor }),
            setExpandVariant: (expandVariant) => set({ expandVariant })
        }),
        {
            name: LocalStorageKeys.DevMetricsScenario,
            storage: createJSONStorage(() => localStorage)
        }
    )
);

export function useChartColorOverrides(dark: boolean): React.CSSProperties {
    const successColor = useMetricsScenarioStore((s) => s.successColor);
    const statusColor = useMetricsScenarioStore((s) => s.statusColor);
    const option = successColorOptions.find((o) => o.value === successColor);
    const success = dark ? option?.dark : option?.light;
    return {
        ...(statusColor === 'logs' ? logsStatusColors : {}),
        ...(success ? { '--color-chart-status-success': success } : {})
    } as React.CSSProperties;
}

export function useMetricsScenario(): MetricsScenario | null {
    const scenarioId = useMetricsScenarioStore((s) => s.scenarioId);
    return metricsScenarios.find((scenario) => scenario.id === scenarioId) ?? null;
}
