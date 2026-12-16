import { Bot } from 'lucide-react';
import { useState } from 'react';
import { useInterval } from 'react-use';

import { Tooltip, TooltipContent, TooltipTrigger } from '@nangohq/design-system';

import { IntegrationLogo } from '@/components/patterns/IntegrationLogo';
import { formatDateToLogFormat } from '@/utils/utils';
import { OperationStatus } from './components/OperationStatus';
import { formatDuration, formatElapsed, formatOperationTime, operationTypeLabel } from './format';

import type { SearchOperationsData } from '@nangohq/types';

const Muted: React.FC = () => <span className="text-text-muted">—</span>;

export const TimestampCell: React.FC<{ createdAt: string; now: Date }> = ({ createdAt, now }) => (
    <span className="truncate type-code-regular-sm text-text-muted">{formatOperationTime(createdAt, now)}</span>
);

export function timestampTitle(operation: SearchOperationsData): string {
    return formatDateToLogFormat(operation.createdAt);
}

export function finishedDuration(operation: SearchOperationsData): string | undefined {
    if (operation.state === 'running' || !operation.startedAt || !operation.endedAt) {
        return undefined;
    }
    return formatDuration(new Date(operation.endedAt).getTime() - new Date(operation.startedAt).getTime());
}

export const Elapsed: React.FC<{ startedAt: string }> = ({ startedAt }) => {
    const [now, setNow] = useState(() => Date.now());
    useInterval(() => setNow(Date.now()), 1000);
    return <>{formatElapsed(now - new Date(startedAt).getTime())}</>;
};

export const DurationCell: React.FC<{ operation: SearchOperationsData }> = ({ operation }) => {
    if (operation.state === 'running' && operation.startedAt) {
        return (
            <span className="truncate type-code-regular-sm text-text-muted">
                <Elapsed startedAt={operation.startedAt} />
            </span>
        );
    }
    const duration = finishedDuration(operation);
    if (!duration) {
        return <Muted />;
    }
    return <span className="truncate type-code-regular-sm text-text-muted">{duration}</span>;
};

export const StatusCell: React.FC<{ operation: SearchOperationsData }> = ({ operation }) => <OperationStatus state={operation.state} />;

export const TypeCell: React.FC<{ operation: SearchOperationsData }> = ({ operation }) => {
    const { type, action } = operationTypeLabel(operation);
    return (
        <span className="truncate text-text-default">
            {type} <span className="text-text-muted">{action}</span>
        </span>
    );
};

const Logo: React.FC<{ operation: SearchOperationsData }> = ({ operation }) =>
    operation.providerName ? <IntegrationLogo provider={operation.providerName} className="size-5 shrink-0 border-transparent bg-transparent p-0" /> : null;

export const IntegrationCell: React.FC<{ operation: SearchOperationsData }> = ({ operation }) => {
    if (!operation.integrationName) {
        return <Muted />;
    }
    return (
        <span className="flex min-w-0 items-center gap-1.5">
            <Logo operation={operation} />
            <span className="truncate text-text-default">{operation.integrationName}</span>
        </span>
    );
};

export const FunctionCell: React.FC<{ operation: SearchOperationsData; withLogo: boolean }> = ({ operation, withLogo }) => {
    const sessionId = operation.actor?.kind === 'session' ? operation.actor.id : null;
    return (
        <span className="flex min-w-0 items-center gap-1.5">
            {withLogo && <Logo operation={operation} />}
            {operation.syncConfigName ? <span className="truncate text-text-strong">{operation.syncConfigName}</span> : <Muted />}
            {sessionId && operation.syncConfigName && (
                <Tooltip>
                    <TooltipTrigger asChild>
                        <span className="flex shrink-0 text-icon-secondary" role="img" aria-label={`Via agent session ${sessionId}`}>
                            <Bot className="size-3.5" />
                        </span>
                    </TooltipTrigger>
                    <TooltipContent>Via agent session {sessionId}</TooltipContent>
                </Tooltip>
            )}
        </span>
    );
};

export const ConnectionCell: React.FC<{ operation: SearchOperationsData }> = ({ operation }) => {
    if (!operation.connectionName) {
        return <Muted />;
    }
    return <span className="truncate type-code-regular-sm text-text-secondary">{operation.connectionName}</span>;
};
