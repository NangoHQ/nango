export type LogsListState = 'loading' | 'error' | 'empty' | 'noResults' | 'rows';

export function logsListState({
    rowCount,
    isLoading,
    isError,
    hasAnyOperation
}: {
    rowCount: number;
    isLoading: boolean;
    isError: boolean;
    hasAnyOperation: boolean | undefined;
}): LogsListState {
    if (rowCount > 0) {
        return 'rows';
    }
    if (isLoading) {
        return 'loading';
    }
    if (isError) {
        return 'error';
    }
    if (hasAnyOperation === undefined) {
        return 'loading';
    }
    return hasAnyOperation ? 'noResults' : 'empty';
}
