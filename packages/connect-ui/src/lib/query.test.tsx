import { describe, expect, it } from 'vitest';

import { APIError, NetworkError } from './api';
import { retryDelay, shouldRetry } from './query';

function apiError(status: number) {
    return new APIError({ res: new Response(null, { status }), json: undefined });
}

describe('shouldRetry', () => {
    it('retries a request that never reached the API', () => {
        expect(shouldRetry(0, new NetworkError(new TypeError('Failed to fetch')))).toBe(true);
    });

    it('retries a server error', () => {
        expect(shouldRetry(0, apiError(502))).toBe(true);
    });

    it('never retries a client error, such as an expired session', () => {
        expect(shouldRetry(0, apiError(401))).toBe(false);
        expect(shouldRetry(0, apiError(400))).toBe(false);
    });

    it('never retries a bug in the UI', () => {
        expect(shouldRetry(0, new Error('boom'))).toBe(false);
        expect(shouldRetry(0, new TypeError("Cannot read properties of undefined (reading 'data')"))).toBe(false);
    });

    it('gives up after three retries', () => {
        expect(shouldRetry(2, apiError(503))).toBe(true);
        expect(shouldRetry(3, apiError(503))).toBe(false);
    });
});

describe('retryDelay', () => {
    it('waits 1, 2, then 4 seconds', () => {
        expect([0, 1, 2].map(retryDelay)).toEqual([1000, 2000, 4000]);
    });
});
