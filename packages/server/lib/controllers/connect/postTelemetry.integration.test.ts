import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { configService, productTracking, seeders } from '@nangohq/shared';

import { getConnectSessionToken, isError, runServer } from '../../utils/tests.js';
import { MAX_CLOCK_SKEW_MS } from './postTelemetry.js';

let api: Awaited<ReturnType<typeof runServer>>;
let connectSessionToken: string;

const endpoint = '/connect/telemetry';

describe(`POST ${endpoint}`, () => {
    beforeAll(async () => {
        api = await runServer();
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        connectSessionToken = await getConnectSessionToken(api, apiKey.secret);
    });

    beforeEach(() => {
        const now = Date.now();
        vi.spyOn(Date, 'now').mockReturnValue(now);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    afterAll(() => {
        api.server.close();
    });

    it.each([
        ['a current timestamp', 0],
        ['a timestamp at the maximum allowed clock skew in the past', -MAX_CLOCK_SKEW_MS],
        ['a timestamp at the maximum allowed clock skew in the future', MAX_CLOCK_SKEW_MS]
    ])('accepts telemetry with %s', async (_description, offset) => {
        const res = await api.fetch(endpoint, {
            method: 'POST',
            body: {
                token: connectSessionToken,
                event: 'open',
                timestamp: new Date(Date.now() + offset)
            }
        });

        expect(res.res.status).toBe(204);
    });

    it.each([
        ['older than the maximum allowed clock skew', -MAX_CLOCK_SKEW_MS - 60_000],
        ['further ahead than the maximum allowed clock skew', MAX_CLOCK_SKEW_MS + 60_000]
    ])('rejects telemetry with a timestamp %s', async (_description, offset) => {
        const res = await api.fetch(endpoint, {
            method: 'POST',
            body: {
                token: connectSessionToken,
                event: 'open',
                timestamp: new Date(Date.now() + offset)
            }
        });

        isError(res.json);
        expect(res.json).toStrictEqual({
            error: {
                code: 'invalid_body',
                errors: [{ code: 'custom', message: `timestamp is more than ${MAX_CLOCK_SKEW_MS}ms away from the current time`, path: ['timestamp'] }]
            }
        });
        expect(res.res.status).toBe(400);
    });

    describe('view:invalid_field', () => {
        it('logs it and counts it as a failed connection attempt, with the field name only', async () => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser();
            await seeders.createConfigSeed(env, 'neon-telemetry', 'neon');
            const token = await getConnectSessionToken(api, apiKey.secret);
            const track = vi.spyOn(productTracking, 'track');

            const res = await api.fetch(endpoint, {
                method: 'POST',
                body: {
                    token,
                    event: 'view:invalid_field',
                    timestamp: new Date(),
                    dimensions: { integration: 'neon-telemetry', field: 'credentials.apiKey' }
                }
            });

            expect(res.res.status).toBe(204);
            await vi.waitFor(() => expect(track).toHaveBeenCalled());
            expect(track.mock.calls[0]?.[0]).toMatchObject({
                name: 'connections:connection_authorize',
                eventProperties: {
                    is_success: false,
                    error_code: 'invalid_field_format',
                    provider: 'neon',
                    auth_mode: 'API_KEY',
                    is_connect_session: true,
                    verification_method: 'endpoint',
                    field_name: 'credentials.apiKey'
                }
            });
        });

        it.each([
            ['a field the provider does not define', 'neon-telemetry', 'credentials.notAField'],
            ['an unknown integration', 'missing-integration', 'credentials.apiKey']
        ])('does not count %s', async (_, integration, field) => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser();
            await seeders.createConfigSeed(env, 'neon-telemetry', 'neon');
            const token = await getConnectSessionToken(api, apiKey.secret);
            const track = vi.spyOn(productTracking, 'track');
            const getConfig = vi.spyOn(configService, 'getIntegrationSummary');

            const res = await api.fetch(endpoint, {
                method: 'POST',
                body: { token, event: 'view:invalid_field', timestamp: new Date(), dimensions: { integration, field } }
            });

            expect(res.res.status).toBe(204);
            await vi.waitFor(() => expect(getConfig).toHaveBeenCalled());
            await getConfig.mock.results[0]?.value;
            expect(track.mock.calls.filter(([event]) => event.name === 'connections:connection_authorize')).toHaveLength(0);
        });

        it('rejects a field that looks like a value rather than a field name', async () => {
            const res = await api.fetch(endpoint, {
                method: 'POST',
                body: {
                    token: connectSessionToken,
                    event: 'view:invalid_field',
                    timestamp: new Date(),
                    dimensions: { integration: 'neon-telemetry', field: 'EAAM5b secret token!' }
                }
            });

            expect(res.res.status).toBe(400);
        });
    });
});
