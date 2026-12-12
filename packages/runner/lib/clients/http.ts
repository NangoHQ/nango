import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';

import { networkError, retryWithBackoff, stringifyError, withInternalTls } from '@nangohq/utils';

import { logger } from '../logger.js';

import type { ReadableStream as WebReadableStream } from 'node:stream/web';

function getErrorCode(error: unknown): string | undefined {
    if (typeof error !== 'object' || error === null) return undefined;
    if ('code' in error && typeof (error as any).code === 'string') return (error as any).code;
    if ('cause' in error) return getErrorCode((error as any).cause);
    return undefined;
}

function shouldRetry(error: unknown, response?: Response): boolean {
    const code = getErrorCode(error);
    if (code && networkError.includes(code)) {
        return true;
    }

    if (response) {
        if (response.status >= 500 || response.status === 429) {
            return true;
        }
    }

    return false;
}

export interface HttpFetchOptions extends RequestInit {
    userAgent?: string;
    // Statuses the caller expects and logs itself
    expectedStatuses?: number[];
}

export interface BackoffOptions {
    startingDelay?: number;
    timeMultiple?: number;
    numOfAttempts?: number;
}

export async function httpFetch(url: string | URL, options?: HttpFetchOptions, backoffOptions?: BackoffOptions): Promise<Response> {
    const { userAgent, expectedStatuses, ...requestInit } = options ?? {};

    const method = requestInit.method || 'GET';

    const headers = new Headers(requestInit.headers);
    if (userAgent) {
        headers.set('User-Agent', userAgent);
    }

    const fetchOptions: RequestInit = withInternalTls({
        ...requestInit,
        headers
    });

    try {
        return await retryWithBackoff(async () => {
            let res: Response;
            try {
                res = await fetch(url, fetchOptions);
            } catch (err) {
                if (shouldRetry(err)) {
                    throw err;
                }

                // Non-retryable network error
                return new Response(JSON.stringify({ error: stringifyError(err, { cause: true }) }), {
                    status: 502,
                    headers: { 'Content-Type': 'application/json' }
                });
            }

            if (!res.ok && !expectedStatuses?.includes(res.status)) {
                logger.error(`${method} ${url.toString()} -> ${res.status} ${res.statusText}`);
            }

            if (shouldRetry(null, res)) {
                throw new Error(`${method} ${url.toString()} -> ${res.status} ${res.statusText}`);
            }

            return res;
        }, backoffOptions);
    } catch (err) {
        // All retries exhausted
        return new Response(JSON.stringify({ error: stringifyError(err, { cause: true }) }), {
            status: 502,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}

export async function* httpStreamNDJson(response: Response): AsyncGenerator<string, void, void> {
    if (!response.body) {
        return;
    }
    const rl = createInterface({ input: Readable.fromWeb(response.body as unknown as WebReadableStream) });
    try {
        for await (const line of rl) {
            const trimmed = line.trim();
            if (trimmed.length > 0) {
                yield trimmed;
            }
        }
    } finally {
        rl.close();
    }
}
