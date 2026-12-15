import { ChevronLeft, X } from 'lucide-react';

import { IconButton, LinkButton } from '@nangohq/design-system';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { Tag } from '@/components/ui/Tag';
import { metricsScenarios, useMetricsScenario, useMetricsScenarioStore } from './metricsScenarios';

const REAL_DATA = 'real';

interface MetricsScenariosContentProps {
    onBack: () => void;
    onClose: () => void;
}

export const MetricsScenariosContent: React.FC<MetricsScenariosContentProps> = ({ onBack, onClose }) => {
    const scenario = useMetricsScenario();
    const setScenario = useMetricsScenarioStore((s) => s.setScenario);

    return (
        <>
            <div className="flex shrink-0 items-center justify-between border-b border-border-muted px-4 py-3">
                <div className="flex items-center gap-2">
                    <IconButton variant="ghost" size="sm" label="Back" onClick={onBack}>
                        <ChevronLeft />
                    </IconButton>
                    <span className="font-medium text-text-default">Metrics</span>
                    {scenario && <Tag variant="info">active</Tag>}
                </div>
                <div className="flex items-center gap-1">
                    {scenario && (
                        <LinkButton size="sm" onClick={() => setScenario(null)}>
                            Reset
                        </LinkButton>
                    )}
                    <IconButton variant="ghost" size="sm" label="Close" onClick={onClose}>
                        <X />
                    </IconButton>
                </div>
            </div>

            <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                <div className="flex flex-col gap-2">
                    <span className="px-1 text-sm text-text-default">Data</span>
                    <Select value={scenario?.id ?? REAL_DATA} onValueChange={(value) => setScenario(value === REAL_DATA ? null : value)}>
                        <SelectTrigger aria-label="Metrics data" className="w-full gap-2 px-2.5 text-sm">
                            <SelectValue placeholder="Real data" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={REAL_DATA}>Real data</SelectItem>
                            {metricsScenarios.map((scenario) => (
                                <SelectItem key={scenario.id} value={scenario.id}>
                                    {scenario.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <p className="px-1 type-text-regular-xs text-text-muted">
                        Replaces the Metrics page data in this browser. Most samples follow real accounts, rescaled so none matches one.
                    </p>
                </div>
            </div>
        </>
    );
};
