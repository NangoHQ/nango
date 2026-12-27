import { addDays, startOfDay } from 'date-fns';

import { days, hours, minutes } from './timeRange';

import type { TimeRange, TimeRangePreset } from './timeRange';
import type { SearchOperations, SearchOperationsType } from '@nangohq/types';

export function expandLogsTypes(types: SearchOperationsType[]): SearchOperationsType[] {
    return [...new Set(types.flatMap((type) => (type === 'tool' || type === 'tool:call' ? [type, 'action:run' as const] : [type])))];
}

type LogsUrlOptions = Omit<
    Partial<{
        [P in keyof SearchOperations['Body']]?: string | undefined;
    }>,
    'period'
> & { operationId?: string | null | number; env: string; day?: Date | null; from?: Date; to?: Date; live?: boolean };

function setParam(usp: URLSearchParams, key: string, value: string | number | string[] | undefined | null): void {
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value)) {
        const filtered = value.filter((v) => v !== '');
        if (filtered.length > 0) usp.set(key, filtered.join(','));
    } else {
        usp.set(key, String(value));
    }
}

export function getLogsUrl(options: LogsUrlOptions): string {
    const usp = new URLSearchParams();

    if (options.day) {
        const from = startOfDay(new Date(options.day));
        usp.set('from', String(from.getTime()));
        usp.set('to', String(addDays(from, 1).getTime()));
    } else if (options.from && options.to) {
        usp.set('from', String(options.from.getTime()));
        usp.set('to', String(options.to.getTime()));
    } else if (!options.live) {
        usp.set('live', 'false');
    }

    setParam(usp, 'operationId', options.operationId != null ? String(options.operationId) : undefined);
    setParam(usp, 'search', options.search);
    setParam(usp, 'limit', options.limit);
    setParam(usp, 'states', options.states);
    setParam(usp, 'types', options.types);
    setParam(usp, 'integrations', options.integrations);
    setParam(usp, 'connections', options.connections);
    setParam(usp, 'syncs', options.syncs);
    setParam(usp, 'cursor', options.cursor ?? undefined);

    usp.sort();
    return `/${options.env}/logs?${usp.toString()}`;
}

export const logsTimeRangePresets: TimeRangePreset[] = [
    { label: 'Last 15 minutes', ms: minutes(15) },
    { label: 'Last hour', ms: hours(1) },
    { label: 'Last 6 hours', ms: hours(6) },
    { label: 'Last 24 hours', ms: hours(24) },
    { label: 'Last 3 days', ms: days(3) },
    { label: 'Last 7 days', ms: days(7) },
    { label: 'Last 14 days', ms: days(14) }
];

export const defaultLogsTimeRange: TimeRange = { kind: 'relative', ms: hours(24) };
