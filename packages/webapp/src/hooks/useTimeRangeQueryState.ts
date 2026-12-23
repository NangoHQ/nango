import { parseAsBoolean, parseAsInteger, parseAsString, useQueryStates } from 'nuqs';
import { useCallback, useEffect, useMemo } from 'react';

import { isLegacyTimeRange, parseTimeRange, timeRangeToParams } from '../utils/timeRange';

import type { TimeRange } from '../utils/timeRange';

const timeRangeParams = { period: parseAsString, from: parseAsInteger, to: parseAsInteger, live: parseAsBoolean };

export function useTimeRangeQueryState(fallback: TimeRange) {
    const [params, setParams] = useQueryStates(timeRangeParams);
    const { period, from, to, live } = params;
    const range = useMemo(() => parseTimeRange({ period, from, to, live }, fallback), [period, from, to, live, fallback]);
    const setRange = useCallback((next: TimeRange) => setParams(timeRangeToParams(next)), [setParams]);

    // Several components parse the URL, so a range resolved against "now" goes back into it for all of them to share.
    const needsNormalizing = isLegacyTimeRange(params);
    useEffect(() => {
        if (needsNormalizing) {
            void setParams(timeRangeToParams(range), { history: 'replace' });
        }
    }, [needsNormalizing, range, setParams]);

    return { range, setRange, isLive: range.kind === 'relative' };
}
