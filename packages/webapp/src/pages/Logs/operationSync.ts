import type { OperationRow, SearchOperations } from '@nangohq/types';
import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';

type OperationsPages = InfiniteData<SearchOperations['Success']>;

export function operationsListKey(env: string) {
    return [env, 'logs:operations:infinite'];
}

// The list's key holds its status filter right after the prefix.
function statusFilter(key: QueryKey): unknown {
    return key[operationsListKey('').length];
}

function withStatus(data: OperationsPages, operations: OperationRow[]): OperationsPages | null {
    const byId = new Map(operations.map((operation) => [operation.id, operation]));
    let changed = false;
    const pages = data.pages.map((page) => {
        let rows: OperationRow[] | null = null;
        page.data.forEach((row, index) => {
            const operation = byId.get(row.id);
            if (!operation || (row.state === operation.state && row.endedAt === operation.endedAt)) {
                return;
            }
            rows ??= [...page.data];
            rows[index] = { ...row, state: operation.state, startedAt: operation.startedAt, endedAt: operation.endedAt };
        });
        if (!rows) {
            return page;
        }
        changed = true;
        return { ...page, data: rows };
    });
    return changed ? { ...data, pages } : null;
}

// Unlike syncOperationIntoLists, never invalidate: a scrolled list would reload every page and shift the rows in view.
export function syncOperationsIntoList(queryClient: QueryClient, key: QueryKey, operations: OperationRow[]) {
    const data = queryClient.getQueryData<OperationsPages>(key);
    const updated = data && withStatus(data, operations);
    if (updated) {
        queryClient.setQueryData(key, updated);
    }
}

export function unfinishedIds(operations: OperationRow[]): string[] {
    return operations.filter((operation) => operation.state === 'waiting' || operation.state === 'running').map((operation) => operation.id);
}

// Compares by time, because the newest loaded row can drop out of the head when it stops matching the status filter.
export function countNewer(head: OperationRow[], loaded: OperationRow[]): number {
    const newest = loaded[0];
    if (!newest) {
        return 0;
    }
    const loadedIds = new Set(loaded.map((operation) => operation.id));
    return head.filter((operation) => !loadedIds.has(operation.id) && operation.createdAt >= newest.createdAt).length;
}

export function findListedOperation(queryClient: QueryClient, env: string, operationId: string): OperationRow | undefined {
    for (const [, data] of queryClient.getQueriesData<OperationsPages>({ queryKey: operationsListKey(env) })) {
        const row = data?.pages.flatMap((page) => page.data).find((operation) => operation.id === operationId);
        if (row) {
            return row;
        }
    }
    return undefined;
}

export function syncOperationIntoLists(queryClient: QueryClient, env: string, operation: OperationRow) {
    for (const [key, data] of queryClient.getQueriesData<OperationsPages>({ queryKey: operationsListKey(env) })) {
        if (!data) {
            continue;
        }
        const updated = withStatus(data, [operation]);
        if (!updated) {
            continue;
        }
        const states = statusFilter(key);
        if (Array.isArray(states) && states.length > 0 && !states.includes(operation.state)) {
            void queryClient.invalidateQueries({ queryKey: key, exact: true });
            continue;
        }
        queryClient.setQueryData(key, updated);
    }
}
