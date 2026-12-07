import { afterEach, describe, expect, it, vi } from 'vitest';

const dogstatsd = vi.hoisted(() => ({
    increment: vi.fn(),
    decrement: vi.fn(),
    gauge: vi.fn(),
    histogram: vi.fn(),
    distribution: vi.fn()
}));

vi.mock('dd-trace', () => ({
    default: {
        dogstatsd
    }
}));

describe('metrics', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.resetModules();
        vi.clearAllMocks();
    });

    async function loadMetrics() {
        return await import('./metrics.js');
    }

    it('imports without parsing the full env schema', async () => {
        vi.stubEnv('EMAIL_HTTP_URL', 'https://mail.example.com/send');
        vi.resetModules();
        await expect(loadMetrics()).resolves.toBeDefined();
    });

    describe('gatedDimensions', () => {
        it('returns nothing when both flags are off', async () => {
            vi.stubEnv('NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY', 'false');
            vi.stubEnv('NANGO_METRICS_INCLUDE_ENVIRONMENT_ID', 'false');
            const { gatedDimensions } = await loadMetrics();
            expect(gatedDimensions({ providerConfigKey: 'github-prod', environmentId: 42 })).toEqual({});
        });

        it('returns nothing when the flags are unset', async () => {
            const { gatedDimensions } = await loadMetrics();
            expect(gatedDimensions({ providerConfigKey: 'github-prod', environmentId: 42 })).toEqual({});
        });

        it('returns only providerConfigKey when only its flag is on', async () => {
            vi.stubEnv('NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY', 'true');
            vi.stubEnv('NANGO_METRICS_INCLUDE_ENVIRONMENT_ID', 'false');
            const { gatedDimensions } = await loadMetrics();
            expect(gatedDimensions({ providerConfigKey: 'github-prod', environmentId: 42 })).toEqual({ providerConfigKey: 'github-prod' });
        });

        it('returns only environmentId when only its flag is on', async () => {
            vi.stubEnv('NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY', 'false');
            vi.stubEnv('NANGO_METRICS_INCLUDE_ENVIRONMENT_ID', 'true');
            const { gatedDimensions } = await loadMetrics();
            expect(gatedDimensions({ providerConfigKey: 'github-prod', environmentId: 42 })).toEqual({ environmentId: 42 });
        });

        it('returns both when both flags are on', async () => {
            vi.stubEnv('NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY', 'TRUE');
            vi.stubEnv('NANGO_METRICS_INCLUDE_ENVIRONMENT_ID', 'true');
            const { gatedDimensions } = await loadMetrics();
            expect(gatedDimensions({ providerConfigKey: 'github-prod', environmentId: 42 })).toEqual({ providerConfigKey: 'github-prod', environmentId: 42 });
        });

        it('leaves out values that are undefined even when their flag is on', async () => {
            vi.stubEnv('NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY', 'true');
            vi.stubEnv('NANGO_METRICS_INCLUDE_ENVIRONMENT_ID', 'true');
            const { gatedDimensions } = await loadMetrics();
            expect(gatedDimensions({ providerConfigKey: undefined, environmentId: 42 })).toEqual({ environmentId: 42 });
        });
    });

    it('sends dimensions passed directly whatever the flags say', async () => {
        vi.stubEnv('NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY', 'false');
        vi.stubEnv('NANGO_METRICS_INCLUDE_ENVIRONMENT_ID', 'false');
        const { increment, Types } = await loadMetrics();
        increment(Types.WEBHOOK_DISPATCH_LARGE_FANOUT, 1, { provider: 'github', environmentId: 42, providerConfigKey: 'github-prod' });
        expect(dogstatsd.increment).toHaveBeenCalledWith(Types.WEBHOOK_DISPATCH_LARGE_FANOUT, 1, {
            provider: 'github',
            environmentId: 42,
            providerConfigKey: 'github-prod'
        });
    });

    it('sends gated dimensions from increment only when their flags are on', async () => {
        vi.stubEnv('NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY', 'false');
        vi.stubEnv('NANGO_METRICS_INCLUDE_ENVIRONMENT_ID', 'true');
        const { increment, gatedDimensions, Types } = await loadMetrics();
        increment(Types.AUTH_SUCCESS, 1, { provider: 'github', ...gatedDimensions({ providerConfigKey: 'github-prod', environmentId: 42 }) });
        expect(dogstatsd.increment).toHaveBeenCalledWith(Types.AUTH_SUCCESS, 1, { provider: 'github', environmentId: 42 });
    });
});
