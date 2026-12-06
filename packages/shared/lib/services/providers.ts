import { createHash } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';

import { updateProviderCache } from '@nangohq/providers';
import { ENVS, getLogger, metrics, parseEnvs, withInternalTls } from '@nangohq/utils';

import { NangoError } from '../utils/error.js';

import type { Provider } from '@nangohq/types';

// Just to avoid changing hundreds of refs
export { getProvider, getProviders } from '@nangohq/providers';

const logger = getLogger('providers');
const envs = parseEnvs(ENVS);

// Without a timeout, a stalled fetch held Lambda runs for ~5 minutes. Not applied to the runner's startup load.
const PROVIDERS_FETCH_TIMEOUT_MS = 5_000;

let polling = false;
let providersHash = '';
let lastLoadAttemptAt: number | undefined;

async function loadAndCacheProviders(providersUrl: string, timeoutMs?: number): Promise<void> {
    const providersRaw = await fetchProvidersRaw(providersUrl, timeoutMs);
    providersHash = createHash('sha1').update(providersRaw).digest('hex');

    updateProviderCache(JSON.parse(providersRaw) as Record<string, Provider>);
    logger.info(`Providers loaded from url ${providersUrl} (${providersHash})`);
}

export async function loadProviders(): Promise<void> {
    const providersUrl = envs.PROVIDERS_URL;

    // fall back to standard disk loading if no URL is provided
    if (!providersUrl) {
        return;
    }

    // Lambda can't poll, so refresh at most once per interval, counting failed attempts too.
    const now = Date.now();
    if (lastLoadAttemptAt !== undefined && now - lastLoadAttemptAt < envs.PROVIDERS_RELOAD_INTERVAL) {
        return;
    }
    lastLoadAttemptAt = now;

    return loadAndCacheProviders(providersUrl, PROVIDERS_FETCH_TIMEOUT_MS);
}

// Monitors for changes to providers over HTTP. Returns a function to clean up
// the monitoring.
export async function monitorProviders(): Promise<() => void> {
    const providersUrl = envs.PROVIDERS_URL;

    // fall back to standard disk loading if no URL is provided
    if (!providersUrl) {
        return () => null;
    }

    await loadAndCacheProviders(providersUrl);

    void pollProviders(providersUrl);

    return () => {
        polling = false;
    };
}

async function pollProviders(providersUrl: string) {
    if (polling) {
        return;
    }

    polling = true;

    const reloadInterval = envs.PROVIDERS_RELOAD_INTERVAL;

    while (polling) {
        await setTimeout(reloadInterval);

        try {
            const providersRaw = await fetchProvidersRaw(providersUrl, PROVIDERS_FETCH_TIMEOUT_MS);
            const newProvidersHash = createHash('sha1').update(providersRaw).digest('hex');

            if (newProvidersHash !== providersHash) {
                providersHash = newProvidersHash;
                updateProviderCache(JSON.parse(providersRaw) as Record<string, Provider>);
                logger.info(`Providers reloaded (${providersHash})`);
            }
        } catch (err) {
            logger.error('Failed to fetch providers.json', err);
        }
    }
}

async function fetchProvidersRaw(providersUrl: string, timeoutMs?: number): Promise<string> {
    const startedAt = Date.now();
    let success = false;
    try {
        const response = await fetch(providersUrl, withInternalTls(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : undefined));

        if (!response.ok) {
            throw new NangoError('providers_json_fetch_failed');
        }

        const providersRaw = await response.text();
        success = true;
        return providersRaw;
    } finally {
        metrics.duration(metrics.Types.PROVIDERS_FETCH_DURATION_MS, Date.now() - startedAt, { success: String(success) });
    }
}
