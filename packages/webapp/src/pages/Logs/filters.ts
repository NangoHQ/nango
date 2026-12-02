import { parseAsArrayOf, parseAsBoolean, parseAsInteger, parseAsString, parseAsStringEnum, parseAsStringLiteral, useQueryState, useQueryStates } from 'nuqs';
import { useCallback, useEffect, useMemo } from 'react';

import { useSearchQueryState } from '@/hooks/useSearchQueryState';
import { defaultLogsTimeRange } from '../../utils/logs';
import { isLegacyTimeRange, parseTimeRange, timeRangeToParams } from '../../utils/timeRange';
import { statusValues, typesList } from './constants';

import type { TimeRange } from '../../utils/timeRange';
import type { LogsState, LogsType } from './constants';

const timeRangeParams = { period: parseAsString, from: parseAsInteger, to: parseAsInteger, live: parseAsBoolean };
const parseStates = parseAsArrayOf(parseAsStringLiteral<LogsState | 'all'>(['all', ...statusValues]), ',').withDefault([]);
const parseTypes = parseAsArrayOf(parseAsStringEnum<LogsType | 'all'>(['all', ...typesList]), ',').withDefault([]);
const parseIds = parseAsArrayOf(parseAsString, ',').withDefault([]);

// nuqs writes shallow updates that React Router's location never sees, so read the browser's.
export function linkWithTimeRange(range: TimeRange): string {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(timeRangeToParams(range))) {
        if (value === null) {
            params.delete(key);
        } else {
            params.set(key, String(value));
        }
    }
    return `${window.location.origin}${window.location.pathname}?${params.toString().replaceAll('%2C', ',')}`;
}

export function useLogsTimeRange() {
    const [params, setParams] = useQueryStates(timeRangeParams);
    const { period, from, to, live } = params;
    const range = useMemo(() => parseTimeRange({ period, from, to, live }, defaultLogsTimeRange), [period, from, to, live]);
    const setRange = useCallback((next: TimeRange) => setParams(timeRangeToParams(next)), [setParams]);

    // Toolbar and list each parse the URL, so a range resolved against "now" goes back into it for both to share.
    const needsNormalizing = isLegacyTimeRange(params);
    useEffect(() => {
        if (needsNormalizing) {
            void setParams(timeRangeToParams(range), { history: 'replace' });
        }
    }, [needsNormalizing, range, setParams]);

    return { range, setRange, isLive: range.kind === 'relative' };
}

/** Links written before empty meant "all" carry an explicit `all`, sometimes next to real values. */
export function withoutAll<T extends string>(values: (T | 'all')[]): T[] {
    return values.filter((value): value is T => value !== 'all');
}

// Types the menu has no row for. Links and the panel's "show only this type" still write them.
const typeAliases: Partial<Record<LogsType, LogsType>> = {
    action: 'tool',
    'action:run': 'tool',
    'tool:call': 'tool',
    'function:invoke': 'function'
};

export function normalizeTypes(values: (LogsType | 'all')[]): LogsType[] {
    return [...new Set(withoutAll(values).map((value) => typeAliases[value] ?? value))];
}

export function useLogsFilters() {
    const { range, setRange, isLive } = useLogsTimeRange();
    const [rawStates, setStates] = useQueryState('states', parseStates);
    const [rawTypes, setTypes] = useQueryState('types', parseTypes);
    const [rawIntegrations, setIntegrations] = useQueryState('integrations', parseIds);
    const [rawConnections, setConnections] = useQueryState('connections', parseIds);
    const [rawSyncs, setSyncs] = useQueryState('syncs', parseIds);
    const [rawAgentSessions, setAgentSessions] = useQueryState('agentSessions', parseIds);

    const states = useMemo(() => withoutAll<LogsState>(rawStates), [rawStates]);
    const types = useMemo(() => normalizeTypes(rawTypes), [rawTypes]);
    const integrations = useMemo(() => withoutAll(rawIntegrations), [rawIntegrations]);
    const connections = useMemo(() => withoutAll(rawConnections), [rawConnections]);
    const syncs = useMemo(() => withoutAll(rawSyncs), [rawSyncs]);
    const agentSessions = useMemo(() => withoutAll(rawAgentSessions), [rawAgentSessions]);

    return {
        range,
        setRange,
        isLive,
        states,
        setStates,
        types,
        setTypes,
        integrations,
        setIntegrations,
        connections,
        setConnections,
        syncs,
        setSyncs,
        agentSessions,
        setAgentSessions
    };
}

export function useLogsFilterReset() {
    const [search, setSearch] = useSearchQueryState();
    const filters = useLogsFilters();

    const anyFilter =
        Boolean(search) ||
        [filters.states, filters.types, filters.integrations, filters.connections, filters.syncs, filters.agentSessions].some((value) => value.length > 0);

    const clearAll = () => {
        setSearch('');
        void filters.setStates([]);
        void filters.setTypes([]);
        void filters.setIntegrations([]);
        void filters.setConnections([]);
        void filters.setSyncs([]);
        void filters.setAgentSessions([]);
    };

    return { anyFilter, clearAll };
}
