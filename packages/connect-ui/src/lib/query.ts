import { QueryClient } from '@tanstack/react-query';

import { isTransientError } from './api';

const MAX_RETRIES = 3;

export function shouldRetry(failureCount: number, error: unknown): boolean {
    return failureCount < MAX_RETRIES && isTransientError(error);
}

export function retryDelay(attemptIndex: number): number {
    return 1000 * 2 ** attemptIndex;
}

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            refetchInterval: 0,
            refetchOnWindowFocus: false,
            refetchOnMount: true,
            staleTime: 60 * 1000 * 5,
            retry: shouldRetry,
            retryDelay
        }
    }
});
