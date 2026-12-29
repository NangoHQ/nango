import { ChevronLeft, ChevronRight, X } from 'lucide-react';

import { Badge, IconButton } from '@nangohq/design-system';

import { metricsScenarios, useMetricsScenario, useMetricsScenarioStore } from './metricsScenarios';

export const MetricsScenarioSwitcher: React.FC = () => {
    const scenario = useMetricsScenario();
    const setScenario = useMetricsScenarioStore((s) => s.setScenario);
    if (!scenario) {
        return null;
    }

    const index = metricsScenarios.findIndex((s) => s.id === scenario.id);
    const step = (offset: number) => {
        const next = metricsScenarios[(index + offset + metricsScenarios.length) % metricsScenarios.length];
        setScenario(next?.id ?? null);
    };

    return (
        <div
            role="toolbar"
            aria-label="Metrics scenario"
            className="fixed top-2 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-ds-full border-ds-hairline border-border-default bg-surface-raised py-0.5 pr-1 pl-1 shadow-md"
        >
            <IconButton variant="ghost" size="sm" label="Previous scenario" onClick={() => step(-1)}>
                <ChevronLeft />
            </IconButton>
            <div className="flex w-12 justify-center">
                <Badge variant="secondary">
                    {index + 1}/{metricsScenarios.length}
                </Badge>
            </div>
            <span className="w-80 truncate px-1 text-center type-text-regular-sm text-text-secondary" title={scenario.label}>
                {scenario.label}
            </span>
            <IconButton variant="ghost" size="sm" label="Next scenario" onClick={() => step(1)}>
                <ChevronRight />
            </IconButton>
            <div className="h-4 w-px bg-border-default" aria-hidden />
            <IconButton variant="ghost" size="sm" label="Back to real data" onClick={() => setScenario(null)}>
                <X />
            </IconButton>
        </div>
    );
};
