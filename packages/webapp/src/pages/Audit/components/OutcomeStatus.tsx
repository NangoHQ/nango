import { StatusIndicator } from '@nangohq/design-system';

import type { StatusIndicatorProps } from '@nangohq/design-system';
import type { AuditOutcome } from '@nangohq/types';

const outcomes: Record<AuditOutcome, { label: string; tone: StatusIndicatorProps['tone'] }> = {
    success: { label: 'Success', tone: 'success' },
    failure: { label: 'Failed', tone: 'danger' },
    denied: { label: 'Denied', tone: 'warning' }
};

export const OutcomeStatus: React.FC<{ outcome: AuditOutcome }> = ({ outcome }) => {
    // Falls back to the raw value: a newer backend can send an outcome this build has no label for.
    const { label, tone } = outcomes[outcome] ?? { label: outcome, tone: 'neutral' };
    return <StatusIndicator tone={tone}>{label}</StatusIndicator>;
};
