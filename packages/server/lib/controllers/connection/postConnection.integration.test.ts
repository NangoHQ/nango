import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { connectionService, externalWebhookService, seeders, webhookDeliveriesService } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';
import { sendAuth } from '@nangohq/webhooks';

import { isError, isSuccess, runServer, shouldBeProtected } from '../../utils/tests.js';

import type { DBConnection, DBEnvironment, DBExternalWebhook, DBWebhookDelivery } from '@nangohq/types';
import type * as WebhooksModule from '@nangohq/webhooks';

vi.mock('@nangohq/webhooks', async (importOriginal) => ({ ...(await importOriginal<typeof WebhooksModule>()), sendAuth: vi.fn() }));

let api: Awaited<ReturnType<typeof runServer>>;

const endpoint = '/connections';

describe(`POST ${endpoint}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });
    afterEach(() => {
        vi.restoreAllMocks();
        vi.mocked(sendAuth).mockClear();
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

    describe('connection created webhook', () => {
        const allOn = { primary_url: 'https://webhook.invalid/primary', secondary_url: 'https://webhook.invalid/secondary', on_auth_creation: true };

        function enableFlag() {
            return vi.spyOn(getFlags(), 'isAtLeastOnceWebhooksEnabled').mockResolvedValue(true);
        }

        async function seed({ settings, provider = 'unauthenticated' }: { settings?: Partial<DBExternalWebhook>; provider?: string } = {}) {
            const { account, env, apiKey } = await seeders.seedAccountEnvAndUser();
            const integration = await seeders.createConfigSeed(env, provider, provider);
            if (settings) {
                (await externalWebhookService.upsert(db.knex, { environment_id: env.id, data: settings })).unwrap();
            }
            return { account, env, secret: apiKey.secret, integration };
        }

        async function getDeliveries(env: DBEnvironment): Promise<DBWebhookDelivery[]> {
            return await db.knex.from<DBWebhookDelivery>('webhook_deliveries').where({ environment_id: env.id }).orderBy('id');
        }

        async function getConnections(env: DBEnvironment): Promise<DBConnection[]> {
            return await db.knex.from<DBConnection>('_nango_connections').where({ environment_id: env.id });
        }

        describe('with at-least-once webhooks', () => {
            it('writes one delivery per URL of the environment with the connection', async () => {
                const flag = enableFlag();
                const { account, env, secret, integration } = await seed({ settings: allOn });

                const res = await api.fetch(endpoint, {
                    method: 'POST',
                    token: secret,
                    body: { provider_config_key: 'unauthenticated', connection_id: 'a', credentials: { type: 'NONE' }, tags: { team: 'a' } }
                });

                isSuccess(res.json);
                expect(flag).toHaveBeenCalledWith(account.uuid);
                const [connection] = await getConnections(env);

                await vi.waitFor(async () => expect((await getDeliveries(env)).map((row) => row.state)).toStrictEqual(['waiting', 'waiting']));
                const rows = await getDeliveries(env);
                expect(rows.map((row) => row.target)).toStrictEqual(['primary', 'secondary']);
                expect(rows[0]!.event_uuid).toBe(rows[1]!.event_uuid);
                for (const row of rows) {
                    expect(row).toMatchObject({
                        event_type: 'connection.created',
                        account_id: account.id,
                        environment_id: env.id,
                        state: 'waiting',
                        event_metadata: {
                            connection: { id: connection!.id, name: 'a' },
                            integration: { id: integration.id, name: 'unauthenticated', provider: 'unauthenticated' }
                        }
                    });
                    expect(row.payload).toStrictEqual({
                        from: 'nango',
                        type: 'auth',
                        connectionId: 'a',
                        providerConfigKey: 'unauthenticated',
                        authMode: 'NONE',
                        provider: 'unauthenticated',
                        environment: env.name,
                        operation: 'creation',
                        tags: { team: 'a' },
                        success: true,
                        occurredAt: connection!.created_at.toISOString()
                    });
                    expect(row.next_attempt_at.getTime()).toBeLessThanOrEqual(Date.now());
                }
            });

            it('writes the delivery as pending, to be sent 10 minutes later when it is never released', async () => {
                enableFlag();
                vi.spyOn(webhookDeliveriesService, 'releasePending').mockResolvedValue(Ok(undefined));
                const { env, secret } = await seed({ settings: allOn });

                const res = await api.fetch(endpoint, {
                    method: 'POST',
                    token: secret,
                    body: { provider_config_key: 'unauthenticated', credentials: { type: 'NONE' } }
                });

                isSuccess(res.json);
                const rows = await getDeliveries(env);
                expect(rows.map((row) => row.state)).toStrictEqual(['pending', 'pending']);
                expect(rows[0]!.next_attempt_at.getTime() - rows[0]!.created_at.getTime()).toBe(10 * 60_000);
            });

            it.each([
                { provider: 'github', credentials: { type: 'OAUTH2', access_token: '123' } },
                { provider: 'anrok', credentials: { type: 'API_KEY', apiKey: '123' } }
            ] as const)('writes the delivery of a $credentials.type connection', async ({ provider, credentials }) => {
                enableFlag();
                const { env, secret } = await seed({ settings: allOn, provider });

                const res = await api.fetch(endpoint, { method: 'POST', token: secret, body: { provider_config_key: provider, credentials } });

                isSuccess(res.json);
                const rows = await getDeliveries(env);
                expect(rows.map((row) => row.event_type)).toStrictEqual(['connection.created', 'connection.created']);
                expect(rows[0]!.payload).toMatchObject({ operation: 'creation', authMode: credentials.type, provider });
            });

            it('writes one delivery to the webhook URL of the connection when it has one', async () => {
                enableFlag();
                const { env, secret } = await seed({ settings: allOn });

                const res = await api.fetch(endpoint, {
                    method: 'POST',
                    token: secret,
                    body: { provider_config_key: 'unauthenticated', credentials: { type: 'NONE' }, webhook_url_override: 'https://webhook.invalid/override' }
                });

                isSuccess(res.json);
                const rows = await getDeliveries(env);
                expect(rows.map((row) => row.target)).toStrictEqual(['https://webhook.invalid/override']);
            });

            it('writes no delivery when the environment does not send creation webhooks', async () => {
                enableFlag();
                const { env, secret } = await seed({ settings: { ...allOn, on_auth_creation: false } });

                const res = await api.fetch(endpoint, {
                    method: 'POST',
                    token: secret,
                    body: { provider_config_key: 'unauthenticated', credentials: { type: 'NONE' } }
                });

                isSuccess(res.json);
                expect(await getDeliveries(env)).toStrictEqual([]);
            });

            it('does not create the connection when the delivery cannot be written', async () => {
                enableFlag();
                vi.spyOn(webhookDeliveriesService, 'create').mockResolvedValue(Err(new Error('failed_to_create_webhook_deliveries')));
                const { env, secret } = await seed({ settings: allOn });

                const res = await api.fetch(endpoint, {
                    method: 'POST',
                    token: secret,
                    body: { provider_config_key: 'unauthenticated', credentials: { type: 'NONE' } }
                });

                expect(res.res.status).toBe(500);
                expect(await getConnections(env)).toStrictEqual([]);
                expect(await getDeliveries(env)).toStrictEqual([]);
            });

            it('sends the webhook of an override from the request and not the one of the creation', async () => {
                enableFlag();
                const { env, secret } = await seed({ settings: allOn, provider: 'anrok' });
                const body = { provider_config_key: 'anrok', connection_id: 'a', credentials: { type: 'API_KEY', apiKey: '123' } } as const;

                isSuccess((await api.fetch(endpoint, { method: 'POST', token: secret, body })).json);
                isSuccess((await api.fetch(endpoint, { method: 'POST', token: secret, body })).json);

                await vi.waitFor(() => expect(sendAuth).toHaveBeenCalled());
                expect(vi.mocked(sendAuth).mock.calls.map(([props]) => props.operation)).toStrictEqual(['override']);
                expect(await getDeliveries(env)).toHaveLength(2);
            });

            it('treats the connection as overridden when a concurrent request created it first', async () => {
                enableFlag();
                const { env, secret } = await seed({ settings: allOn, provider: 'anrok' });
                const body = { provider_config_key: 'anrok', connection_id: 'a', credentials: { type: 'API_KEY', apiKey: '123' } } as const;
                isSuccess((await api.fetch(endpoint, { method: 'POST', token: secret, body })).json);

                vi.spyOn(connectionService, 'checkIfConnectionExists').mockResolvedValue(null);
                isSuccess((await api.fetch(endpoint, { method: 'POST', token: secret, body })).json);

                expect(await getConnections(env)).toHaveLength(1);
                expect(await getDeliveries(env)).toHaveLength(2);
                await vi.waitFor(() => expect(sendAuth).toHaveBeenCalled());
                expect(vi.mocked(sendAuth).mock.calls.map(([props]) => props.operation)).toStrictEqual(['override']);
            });
        });

        it('sends the webhook from the request when at-least-once webhooks are off', async () => {
            const { env, secret } = await seed({ settings: allOn });

            const res = await api.fetch(endpoint, {
                method: 'POST',
                token: secret,
                body: { provider_config_key: 'unauthenticated', credentials: { type: 'NONE' } }
            });

            isSuccess(res.json);
            await vi.waitFor(() => expect(sendAuth).toHaveBeenCalled());
            expect(vi.mocked(sendAuth).mock.calls.map(([props]) => props.operation)).toStrictEqual(['creation']);
            expect(await getDeliveries(env)).toStrictEqual([]);
        });
    });
});
