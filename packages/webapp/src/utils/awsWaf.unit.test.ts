// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ensureAwsWafToken as EnsureAwsWafToken } from './awsWaf';

const url = 'https://example.us-west-2.sdk.awswaf.com/a/b/';
const getToken = vi.fn<() => Promise<string | null>>();
let ensureAwsWafToken: typeof EnsureAwsWafToken;

const scripts = () => document.head.querySelectorAll('script');

function finishLoading() {
    window.AwsWafIntegration = { getToken };
    scripts()[0]!.onload!(new Event('load'));
}

describe('ensureAwsWafToken', () => {
    beforeEach(async () => {
        vi.useFakeTimers();
        vi.resetModules();
        getToken.mockReset().mockResolvedValue('token');
        document.head.innerHTML = '';
        delete window.AwsWafIntegration;
        delete window.awsWafCookieDomainList;
        ({ ensureAwsWafToken } = await import('./awsWaf'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('sets the cookie domain before loading the script, then gets a token', async () => {
        const done = ensureAwsWafToken(url);
        expect(window.awsWafCookieDomainList).toEqual(['nango.dev']);
        expect(scripts()[0]!.src).toBe('https://example.us-west-2.sdk.awswaf.com/a/b/challenge.js');

        finishLoading();
        await done;
        expect(getToken).toHaveBeenCalledTimes(1);
    });

    it('loads the script once and asks for a token on every call', async () => {
        const first = ensureAwsWafToken(url);
        finishLoading();
        await first;
        await ensureAwsWafToken(url);

        expect(scripts()).toHaveLength(1);
        expect(getToken).toHaveBeenCalledTimes(2);
    });

    it('resolves when the script is blocked, and loads it again on the next call', async () => {
        const blocked = ensureAwsWafToken(url);
        scripts()[0]!.onerror!(new Event('error'));
        await expect(blocked).resolves.toBeUndefined();

        const retry = ensureAwsWafToken(url);
        expect(scripts()).toHaveLength(1);
        finishLoading();
        await retry;
        expect(getToken).toHaveBeenCalledTimes(1);
    });

    it('resolves when getting a token fails', async () => {
        getToken.mockRejectedValue(new Error('network'));
        const done = ensureAwsWafToken(url);
        finishLoading();
        await expect(done).resolves.toBeUndefined();
    });

    it('gives up on a stalled script, and loads it again on the next call', async () => {
        const stalled = ensureAwsWafToken(url);
        await vi.advanceTimersByTimeAsync(10_000);
        await expect(stalled).resolves.toBeUndefined();
        expect(scripts()).toHaveLength(0);

        const retry = ensureAwsWafToken(url);
        finishLoading();
        await retry;
        expect(getToken).toHaveBeenCalledTimes(1);
    });
});
