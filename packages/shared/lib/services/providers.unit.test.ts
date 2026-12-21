import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UtilsModule from '@nangohq/utils';
import type { Mock } from 'vitest';

const mocks = vi.hoisted(() => ({ duration: vi.fn() }));

vi.mock('@nangohq/utils', async (importOriginal) => {
    const actual = await importOriginal<typeof UtilsModule>();
    return { ...actual, metrics: { ...actual.metrics, duration: mocks.duration } };
});

const PROVIDERS_URL = 'http://providers.test/providers.json';
const RELOAD_INTERVAL_MS = 60_000;

/** A fresh copy of the module, like a Lambda container's first invocation. */
async function loadModule() {
    vi.resetModules();
    return await import('./providers.js');
}

function okResponse(body = '{}') {
    return new Response(body, { status: 200 });
}

describe('loadProviders', () => {
    let fetchMock: Mock<typeof fetch>;
    let now: number;

    beforeEach(() => {
        vi.stubEnv('PROVIDERS_URL', PROVIDERS_URL);
        vi.stubEnv('PROVIDERS_RELOAD_INTERVAL', String(RELOAD_INTERVAL_MS));
        fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(okResponse()));
        vi.stubGlobal('fetch', fetchMock);
        now = 1_000_000;
        vi.spyOn(Date, 'now').mockImplementation(() => now);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        mocks.duration.mockClear();
    });

    it('does nothing without PROVIDERS_URL', async () => {
        vi.stubEnv('PROVIDERS_URL', undefined);
        const { loadProviders } = await loadModule();

        await loadProviders();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('fetches on the first invocation, then at most once per reload interval', async () => {
        const { loadProviders } = await loadModule();

        await loadProviders();
        now += RELOAD_INTERVAL_MS - 1;
        await loadProviders();
        expect(fetchMock).toHaveBeenCalledTimes(1);

        now += 1;
        await loadProviders();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('does not retry a failed fetch until the interval has passed, so an unreachable URL costs one fetch per interval', async () => {
        fetchMock.mockImplementation(() => Promise.resolve(new Response('nope', { status: 503 })));
        const { loadProviders } = await loadModule();

        await expect(loadProviders()).rejects.toThrow();
        await loadProviders();
        expect(fetchMock).toHaveBeenCalledTimes(1);

        now += RELOAD_INTERVAL_MS;
        await expect(loadProviders()).rejects.toThrow();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('gives up on a stalled fetch after the timeout instead of waiting for the platform default', async () => {
        const controller = new AbortController();
        const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
        // A fetch that never answers until its signal aborts.
        fetchMock.mockImplementation(
            (_url, init) =>
                new Promise((_resolve, reject) => {
                    init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError')));
                })
        );
        const { loadProviders } = await loadModule();

        const pending = loadProviders();
        controller.abort();

        await expect(pending).rejects.toThrow('timeout');
        expect(timeoutSpy).toHaveBeenCalledWith(5_000);
    });

    it('records how long each fetch took, and whether it succeeded', async () => {
        const { loadProviders } = await loadModule();
        fetchMock.mockImplementation(() => {
            now += 120;
            return Promise.resolve(okResponse());
        });

        await loadProviders();

        expect(mocks.duration).toHaveBeenCalledWith('nango.providers.fetch.duration_ms', 120, { success: 'true' });

        now += RELOAD_INTERVAL_MS;
        fetchMock.mockImplementation(() => Promise.resolve(new Response('nope', { status: 500 })));
        await expect(loadProviders()).rejects.toThrow();

        expect(mocks.duration).toHaveBeenLastCalledWith('nango.providers.fetch.duration_ms', 0, { success: 'false' });
    });
});
