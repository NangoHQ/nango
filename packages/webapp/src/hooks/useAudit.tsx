import { useInfiniteQuery } from '@tanstack/react-query';

import { APIError, apiFetch } from '../utils/api';
import { downloadBlob } from '../utils/download';
import { resolveTimeRange, serializeTimeRange } from '../utils/timeRange';

import type { TimeRange } from '../utils/timeRange';
import type { AuditAction, AuditResource, GetAuditTrail, GetAuditTrailExport } from '@nangohq/types';

interface AuditTrailFilters {
    from?: string | undefined;
    to?: string | undefined;
    resources?: AuditResource[] | undefined;
    actions?: AuditAction[] | undefined;
}

function auditFilterParams(filters: AuditTrailFilters): URLSearchParams {
    const params = new URLSearchParams();
    if (filters.from) {
        params.append('from', filters.from);
    }
    if (filters.to) {
        params.append('to', filters.to);
    }
    if (filters.resources?.length) {
        params.append('resources', filters.resources.join(','));
    }
    if (filters.actions?.length) {
        params.append('actions', filters.actions.join(','));
    }
    return params;
}

function toWindow({ from, to }: { from: Date; to: Date }): AuditTrailWindow {
    return { from: from.toISOString(), to: to.toISOString() };
}

interface AuditTrailQuery {
    range: TimeRange;
    resources: AuditResource[];
    actions: AuditAction[];
}

interface AuditTrailWindow {
    from: string;
    to: string;
}

type AuditTrailPage = GetAuditTrail['Success'] & { window: AuditTrailWindow };

export function useApiGetAuditTrail({ range, resources, actions }: AuditTrailQuery, options?: { enabled?: boolean }) {
    return useInfiniteQuery<AuditTrailPage, APIError, { pages: AuditTrailPage[] }, unknown[], (AuditTrailWindow & { cursor: string }) | null>({
        enabled: options?.enabled ?? true,
        queryKey: ['audit-trail:infinite', serializeTimeRange(range), resources, actions],
        queryFn: async ({ pageParam, signal }) => {
            // Older pages reuse the first page's window, or a sliding `from` would skip events at the boundary.
            const pageWindow = pageParam ? { from: pageParam.from, to: pageParam.to } : toWindow(resolveTimeRange(range));
            const params = auditFilterParams({ ...pageWindow, resources, actions });
            params.append('showTotal', 'true');
            if (pageParam) {
                params.append('cursor', pageParam.cursor);
            }

            const qs = params.toString();
            const res = await apiFetch(`/api/v1/audit-trail${qs ? `?${qs}` : ''}`, { method: 'GET', signal });
            const json = (await res.json()) as GetAuditTrail['Reply'];
            if (res.status !== 200 || 'error' in json) {
                throw new APIError({ res, json });
            }
            return { ...json, window: pageWindow };
        },
        initialPageParam: null,
        getNextPageParam: (lastPage) => (lastPage.pagination.nextCursor ? { ...lastPage.window, cursor: lastPage.pagination.nextCursor } : null),
        refetchOnWindowFocus: false
    });
}

export async function apiAuditTrailExport(filters: AuditTrailFilters): Promise<{ truncated: boolean }> {
    const qs = auditFilterParams(filters).toString();
    const res = await apiFetch(`/api/v1/audit-trail/export${qs ? `?${qs}` : ''}`, { method: 'GET' });
    if (!res.ok) {
        const json = (await res.json()) as GetAuditTrailExport['Errors'];
        throw new APIError({ res, json });
    }

    downloadBlob(await res.blob(), 'nango-audit-trail.csv');

    return { truncated: res.headers.get('x-nango-audit-export-truncated') === 'true' };
}
