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

    describe('high-cardinality dimensions', () => {
        it('drops providerConfigKey and environmentId by default', async () => {
            const { increment, Types } = await loadMetrics();
            increment(Types.AUTH_SUCCESS, 1, { provider: 'github', providerConfigKey: 'github-prod', environmentId: 42 });
            expect(dogstatsd.increment).toHaveBeenCalledWith(Types.AUTH_SUCCESS, 1, { provider: 'github' });
        });

        it('sends the dimensions the config switches on', async () => {
            vi.stubEnv('NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS', '{"environmentId": true}');
            const { increment, Types } = await loadMetrics();
            increment(Types.AUTH_SUCCESS, 1, { provider: 'github', providerConfigKey: 'github-prod', environmentId: 42 });
            expect(dogstatsd.increment).toHaveBeenCalledWith(Types.AUTH_SUCCESS, 1, { provider: 'github', environmentId: 42 });
        });

        it('keeps the defaults when the config names other dimensions', async () => {
            vi.stubEnv('NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS', '{"providerConfigId": true}');
            const { increment, Types } = await loadMetrics();
            increment(Types.AUTH_SUCCESS, 1, { provider: 'github', providerConfigKey: 'github-prod', environmentId: 42 });
            expect(dogstatsd.increment).toHaveBeenCalledWith(Types.AUTH_SUCCESS, 1, { provider: 'github' });
        });

        it('drops a dimension the config adds as high cardinality', async () => {
            vi.stubEnv('NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS', '{"accountId": false}');
            const { increment, Types } = await loadMetrics();
            increment(Types.PROXY, 1, { accountId: 1, provider: 'github' });
            expect(dogstatsd.increment).toHaveBeenCalledWith(Types.PROXY, 1, { provider: 'github' });
        });

        it('treats the deprecated providerConfigKey flag as switching providerConfigKey on', async () => {
            vi.stubEnv('NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY', 'TRUE');
            const { increment, Types } = await loadMetrics();
            increment(Types.AUTH_SUCCESS, 1, { provider: 'github', providerConfigKey: 'github-prod', environmentId: 42 });
            expect(dogstatsd.increment).toHaveBeenCalledWith(Types.AUTH_SUCCESS, 1, { provider: 'github', providerConfigKey: 'github-prod' });
        });

        it('lets the config override the deprecated flag', async () => {
            vi.stubEnv('NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY', 'true');
            vi.stubEnv('NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS', '{"providerConfigKey": false}');
            const { increment, Types } = await loadMetrics();
            increment(Types.AUTH_SUCCESS, 1, { provider: 'github', providerConfigKey: 'github-prod' });
            expect(dogstatsd.increment).toHaveBeenCalledWith(Types.AUTH_SUCCESS, 1, { provider: 'github' });
        });

        it('falls back to the defaults when the config is invalid', async () => {
            vi.stubEnv('NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS', 'not json');
            const { increment, Types } = await loadMetrics();
            increment(Types.AUTH_SUCCESS, 1, { provider: 'github', providerConfigKey: 'github-prod', environmentId: 42 });
            expect(dogstatsd.increment).toHaveBeenCalledWith(Types.AUTH_SUCCESS, 1, { provider: 'github' });
        });

        it('picks up a config change without reloading the module', async () => {
            const { increment, Types } = await loadMetrics();
            increment(Types.AUTH_SUCCESS, 1, { environmentId: 42 });
            vi.stubEnv('NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS', '{"environmentId": true}');
            increment(Types.AUTH_SUCCESS, 1, { environmentId: 42 });
            expect(dogstatsd.increment).toHaveBeenNthCalledWith(1, Types.AUTH_SUCCESS, 1, {});
            expect(dogstatsd.increment).toHaveBeenNthCalledWith(2, Types.AUTH_SUCCESS, 1, { environmentId: 42 });
        });

        it('sends a value wrapped in alwaysSend unwrapped, even when its dimension is off', async () => {
            const { increment, alwaysSend, Types } = await loadMetrics();
            increment(Types.WEBHOOK_DISPATCH_LARGE_FANOUT, 1, { provider: 'github', environmentId: alwaysSend(42), providerConfigKey: 'github-prod' });
            expect(dogstatsd.increment).toHaveBeenCalledWith(Types.WEBHOOK_DISPATCH_LARGE_FANOUT, 1, { provider: 'github', environmentId: 42 });
        });

        it('applies the policy in every function that takes dimensions', async () => {
            const { decrement, gauge, duration, distribution, Types } = await loadMetrics();
            const dimensions = { provider: 'github', environmentId: 42 };
            decrement(Types.AUTH_SUCCESS, 1, dimensions);
            gauge(Types.AUTH_SUCCESS, 1, dimensions);
            duration(Types.AUTH_SUCCESS, 1, dimensions);
            distribution(Types.AUTH_SUCCESS, 1, dimensions);
            expect(dogstatsd.decrement).toHaveBeenCalledWith(Types.AUTH_SUCCESS, 1, { provider: 'github' });
            expect(dogstatsd.gauge).toHaveBeenCalledWith(Types.AUTH_SUCCESS, 1, { provider: 'github' });
            expect(dogstatsd.distribution).toHaveBeenNthCalledWith(1, Types.AUTH_SUCCESS, 1, { provider: 'github' });
            expect(dogstatsd.distribution).toHaveBeenNthCalledWith(2, Types.AUTH_SUCCESS, 1, { provider: 'github' });
        });

        it('sends no dimensions when none are given', async () => {
            const { increment, Types } = await loadMetrics();
            increment(Types.AUTH_SUCCESS, 1);
            expect(dogstatsd.increment).toHaveBeenCalledWith(Types.AUTH_SUCCESS, 1, {});
        });
    });
});
