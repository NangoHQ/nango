import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { productTracking, seeders } from '@nangohq/shared';

import { isError, isSuccess, runServer, shouldBeProtected } from '../../utils/tests.js';

let api: Awaited<ReturnType<typeof runServer>>;

const endpoint = '/connections';

describe(`POST ${endpoint}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    it('should be protected', async () => {
        const res = await api.fetch(endpoint, {
            method: 'POST',
            // @ts-expect-error on purpose
            body: {}
        });

        shouldBeProtected(res);
    });

    it('should return a resource capped error when creating a connection at the cap', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser({ plan: { connections_max: 0 } });
        const config = await seeders.createConfigSeed(env, 'unauthenticated', 'unauthenticated');

        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            body: { provider_config_key: config.unique_key, credentials: { type: 'NONE' } }
        });

        isError(res.json);
        expect(res.res.status).toBe(400);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: {
                code: 'resource_capped',
                message: 'Reached maximum number of allowed connections. Upgrade your plan to get rid of connection limits.'
            }
        });
    });

    it('should validate oauth2 credentials', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            // @ts-expect-error on purpose
            body: { provider_config_key: 'github', credentials: { type: 'OAUTH2' } }
        });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: {
                code: 'invalid_body',
                errors: [{ code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'access_token'] }]
            }
        });
    });

    it('should validate oauth2_cc credentials', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            // @ts-expect-error on purpose
            body: { provider_config_key: 'github', credentials: { type: 'OAUTH2_CC' } }
        });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: {
                code: 'invalid_body',
                errors: [
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'token'] },
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'client_id'] },
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'client_secret'] }
                ]
            }
        });
    });

    it('should validate oauth1 credentials', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            // @ts-expect-error on purpose
            body: { provider_config_key: 'github', credentials: { type: 'OAUTH1' } }
        });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: {
                code: 'invalid_body',
                errors: [
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'oauth_token'] },
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'oauth_token_secret'] }
                ]
            }
        });
    });

    it('should validate api_key credentials', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            // @ts-expect-error on purpose
            body: { provider_config_key: 'github', credentials: { type: 'API_KEY' } }
        });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: {
                code: 'invalid_body',
                errors: [{ code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'apiKey'] }]
            }
        });
    });

    it('should validate basic credentials', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            // @ts-expect-error on purpose
            body: { provider_config_key: 'github', credentials: { type: 'BASIC' } }
        });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: {
                code: 'invalid_body',
                errors: [
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'username'] },
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'password'] }
                ]
            }
        });
    });

    it('should validate none credentials', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            // @ts-expect-error on purpose
            body: { provider_config_key: 'unauthenticated', credentials: { type: 'NONE', foo: 'bar' } }
        });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: {
                code: 'invalid_body',
                errors: [{ code: 'unrecognized_keys', message: 'Unrecognized key: "foo"', path: ['credentials'] }]
            }
        });
    });

    it('should validate TBA credentials', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            // @ts-expect-error on purpose
            body: { provider_config_key: 'github', credentials: { type: 'TBA' } }
        });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: {
                code: 'invalid_body',
                errors: [
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'token_id'] },
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'token_secret'] }
                ]
            }
        });
    });

    it('should validate APP credentials', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            // @ts-expect-error on purpose
            body: { provider_config_key: 'github', credentials: { type: 'APP' } }
        });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: {
                code: 'invalid_body',
                errors: [
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'app_id'] },
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['credentials', 'installation_id'] }
                ]
            }
        });
    });

    it('should import oauth2 connection', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            body: {
                provider_config_key: 'github',
                credentials: { type: 'OAUTH2', access_token: '123' },
                end_user: { id: '123', display_name: 'John Doe', tags: { projectId: '123' } }
            }
        });

        isSuccess(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            connection_config: {},
            webhook_url_override: null,
            connection_id: expect.any(String),
            created_at: expect.toBeIsoDate(),
            credentials: {
                access_token: '123',
                raw: {
                    access_token: '123',
                    type: 'OAUTH2'
                },
                type: 'OAUTH2'
            },
            end_user: {
                id: '123',
                email: null,
                display_name: 'John Doe',
                organization: null,
                tags: { projectId: '123' }
            },
            errors: [],
            id: expect.any(Number),
            last_fetched_at: expect.toBeIsoDate(),
            metadata: {},
            provider: 'github',
            provider_config_key: 'github',
            tags: { end_user_id: '123', end_user_display_name: 'John Doe', projectid: '123' },
            updated_at: expect.toBeIsoDate()
        });
    });

    it('should reject a webhook_url override pointing to nango.dev', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            body: {
                provider_config_key: 'github',
                credentials: { type: 'OAUTH2', access_token: '123' },
                webhook_url_override: 'https://api.nango.dev/hook'
            }
        });

        isError(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            error: {
                code: 'invalid_body',
                errors: [
                    {
                        code: 'custom',
                        message: `Webhook URLs cannot point to Nango's domain (nango.dev).`,
                        path: ['webhook_url_override']
                    }
                ]
            }
        });
    });

    it('should store a valid webhook_url_override (not in connection_config)', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            body: {
                provider_config_key: 'github',
                credentials: { type: 'OAUTH2', access_token: '123' },
                webhook_url_override: 'https://example.com/webhooks-from-nango'
            }
        });

        isSuccess(res.json);
        expect(res.json.webhook_url_override).toBe('https://example.com/webhooks-from-nango');
        expect(res.json.connection_config).toStrictEqual({});
    });

    it('should import oauth2 connection with config_override', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(env, 'github', 'github');
        const res = await api.fetch(endpoint, {
            method: 'POST',
            token: apiKey.secret,
            body: {
                provider_config_key: 'github',
                credentials: {
                    type: 'OAUTH2',
                    access_token: '123',
                    config_override: { client_id: 'override_client_id', client_secret: 'override_client_secret' }
                },
                end_user: { id: '123', display_name: 'John Doe', tags: { projectId: '123' } }
            }
        });

        isSuccess(res.json);
        expect(res.json).toStrictEqual<typeof res.json>({
            connection_config: {},
            webhook_url_override: null,
            connection_id: expect.any(String),
            created_at: expect.toBeIsoDate(),
            credentials: {
                access_token: '123',
                config_override: { client_id: 'override_client_id', client_secret: 'override_client_secret' },
                raw: {
                    access_token: '123',
                    config_override: { client_id: 'override_client_id', client_secret: 'override_client_secret' },
                    type: 'OAUTH2'
                },
                type: 'OAUTH2'
            },
            end_user: {
                id: '123',
                email: null,
                display_name: 'John Doe',
                organization: null,
                tags: { projectId: '123' }
            },
            errors: [],
            id: expect.any(Number),
            last_fetched_at: expect.toBeIsoDate(),
            metadata: {},
            provider: 'github',
            provider_config_key: 'github',
            tags: { end_user_id: '123', end_user_display_name: 'John Doe', projectid: '123' },
            updated_at: expect.toBeIsoDate()
        });
    });

    describe('tags', () => {
        it('should import connection with valid tags and return tags in response', async () => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser();
            await seeders.createConfigSeed(env, 'github', 'github');
            const tags = { projectid: '123', environment: 'production' };
            const res = await api.fetch(endpoint, {
                method: 'POST',
                token: apiKey.secret,
                body: {
                    provider_config_key: 'github',
                    credentials: { type: 'OAUTH2', access_token: '123' },
                    tags
                }
            });

            isSuccess(res.json);
            expect(res.json).toMatchObject({
                provider_config_key: 'github',
                tags
            });
        });

        it('should import connection without tags', async () => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser();
            await seeders.createConfigSeed(env, 'github', 'github');
            const res = await api.fetch(endpoint, {
                method: 'POST',
                token: apiKey.secret,
                body: {
                    provider_config_key: 'github',
                    credentials: { type: 'OAUTH2', access_token: '123' }
                }
            });

            isSuccess(res.json);
            expect(res.json).toMatchObject({
                provider_config_key: 'github',
                tags: {}
            });
        });

        it('should fail with invalid tags', async () => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser();
            await seeders.createConfigSeed(env, 'github', 'github');
            const res = await api.fetch(endpoint, {
                method: 'POST',
                token: apiKey.secret,
                body: {
                    provider_config_key: 'github',
                    credentials: { type: 'OAUTH2', access_token: '123' },
                    tags: { '123invalid': 'value' }
                }
            });

            isError(res.json);
            expect(res.json).toMatchObject({
                error: { code: 'invalid_body' }
            });
            expect(res.res.status).toBe(400);
        });

        it('should import connection with both tags and end_user', async () => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser();
            await seeders.createConfigSeed(env, 'github', 'github');
            const tags = { projectid: '456' };
            const res = await api.fetch(endpoint, {
                method: 'POST',
                token: apiKey.secret,
                body: {
                    provider_config_key: 'github',
                    credentials: { type: 'OAUTH2', access_token: '123' },
                    end_user: { id: 'user-123', display_name: 'Test User' },
                    tags
                }
            });

            isSuccess(res.json);
            expect(res.json).toMatchObject({
                provider_config_key: 'github',
                // Merged tags: end_user generated tags + explicit tags (explicit tags take priority)
                tags: { end_user_id: 'user-123', end_user_display_name: 'Test User', projectid: '456' },
                end_user: {
                    id: 'user-123',
                    display_name: 'Test User'
                }
            });
        });
    });

    describe('connections:connection_authorize', () => {
        afterEach(() => {
            vi.restoreAllMocks();
        });

        function authorizeEvents(track: { mock: { calls: unknown[][] } }) {
            return track.mock.calls
                .map(([event]) => event as { name: string; eventProperties: Record<string, unknown> })
                .filter((event) => event.name === 'connections:connection_authorize');
        }

        it('counts an imported connection, naming the integration from the body', async () => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser();
            const config = await seeders.createConfigSeed(env, 'asana-import', 'asana');
            const track = vi.spyOn(productTracking, 'track');

            const res = await api.fetch(endpoint, {
                method: 'POST',
                token: apiKey.secret,
                body: { provider_config_key: config.unique_key, credentials: { type: 'OAUTH2', access_token: 'imported-token' } }
            });

            expect(res.res.status).toBe(201);
            await vi.waitFor(() => expect(authorizeEvents(track)).toHaveLength(1));
            expect(authorizeEvents(track)[0]?.eventProperties).toMatchObject({
                is_success: true,
                provider: 'asana',
                auth_mode: 'OAUTH2',
                is_connect_session: false
            });
        });

        it('counts a rejected import with its error code', async () => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser({ plan: { connections_max: 0 } });
            const config = await seeders.createConfigSeed(env, 'asana-capped', 'asana');
            const track = vi.spyOn(productTracking, 'track');

            await api.fetch(endpoint, {
                method: 'POST',
                token: apiKey.secret,
                body: { provider_config_key: config.unique_key, credentials: { type: 'OAUTH2', access_token: 'imported-token' } }
            });

            await vi.waitFor(() => expect(authorizeEvents(track)).toHaveLength(1));
            expect(authorizeEvents(track)[0]?.eventProperties).toMatchObject({ is_success: false, error_code: 'resource_capped', provider: 'asana' });
        });

        it('does not count an import for an auth mode the pipeline does not add', async () => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser();
            const config = await seeders.createConfigSeed(env, 'unauthenticated-import', 'unauthenticated');
            const track = vi.spyOn(productTracking, 'track');

            const res = await api.fetch(endpoint, {
                method: 'POST',
                token: apiKey.secret,
                body: { provider_config_key: config.unique_key, credentials: { type: 'NONE' } }
            });

            expect(res.res.status).toBe(201);
            await new Promise((resolve) => setTimeout(resolve, 200));
            expect(authorizeEvents(track)).toHaveLength(0);
        });
    });
});
