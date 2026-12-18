import { beforeAll, describe, expect, it, vi } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';

import { createConfigSeed, createConfigSeeds, createPreprovisionedProviderConfigSeed } from '../seeders/config.seeder.js';
import { createConnectionSeed, createConnectionSeeds, getTestConnection } from '../seeders/connection.seeder.js';
import { createEndUser } from '../seeders/endUser.seeder.js';
import { createEnvironmentSeed } from '../seeders/environment.seeder.js';
import { seedAccountEnvAndUser } from '../seeders/global.seeder.js';
import { createSyncSeeds } from '../seeders/sync.seeder.js';
import { ConnectionCreationCappedError } from '../utils/error.js';
import connectionService from './connection.service.js';
import environmentService from './environment.service.js';
import { errorNotificationService } from './notification/error.service.js';

import type { Config as ProviderConfig } from '../models/Provider.js';
import type { Metadata } from '@nangohq/types';

describe('Connection service integration tests', () => {
    beforeAll(async () => {
        await multipleMigrations();
    });

    describe('search', () => {
        it('filters by provider', async () => {
            const env = await createEnvironmentSeed();
            await createConfigSeed(env, 'custom-github', 'github');
            await createConfigSeed(env, 'custom-slack', 'slack');
            const github = await createConnectionSeed({ env, provider: 'custom-github', connectionId: 'shared-connection' });
            const slack = await createConnectionSeed({ env, provider: 'custom-slack', connectionId: 'shared-connection' });

            const search = async (provider?: string) =>
                (await connectionService.search(db.knex, { environmentId: env.id, filter: { connectionId: 'shared-connection', provider } })).unwrap();

            expect((await search('github')).map((connection) => connection.id)).toEqual([github.id]);
            expect((await search('slack')).map((connection) => connection.id)).toEqual([slack.id]);
            expect(await search('unknown')).toEqual([]);
            expect((await search()).map((connection) => connection.id)).toEqual([github.id, slack.id]);
        });
    });

    describe('connection cap', () => {
        it('rejects inserting a new connection at the cap', async () => {
            const { env } = await seedAccountEnvAndUser({ plan: { connections_max: 0 } });
            const config = await createConfigSeed(env, `capped-${Math.random().toString(36).slice(2, 10)}`, 'unauthenticated');

            await expect(
                connectionService.upsertUnauthConnection(db.knex, {
                    connectionId: 'new-connection',
                    providerConfigKey: config.unique_key,
                    environment: env
                })
            ).rejects.toBeInstanceOf(ConnectionCreationCappedError);

            await expect(
                connectionService.checkIfConnectionExists(db.knex, {
                    connectionId: 'new-connection',
                    providerConfigKey: config.unique_key,
                    environmentId: env.id
                })
            ).resolves.toBeNull();
        });

        it('allows completing an existing staged connection at the cap', async () => {
            const { env, plan } = await seedAccountEnvAndUser();
            const config = await createConfigSeed(env, `reconnect-${Math.random().toString(36).slice(2, 10)}`, 'unauthenticated');
            const existing = await createConnectionSeed({ env, provider: config.unique_key, connectionId: 'existing-connection' });
            await db.knex('plans').where({ id: plan.id }).update({ connections_max: 1 });

            const [updated] = await connectionService.upsertConnection(db.knex, {
                connectionId: existing.connection_id,
                providerConfigKey: config.unique_key,
                environmentId: env.id,
                parsedRawCredentials: { type: 'API_KEY', apiKey: 'updated' },
                connectionConfig: { reconnected: true }
            });

            expect(updated?.operation).toBe('override');
        });

        it('does not exceed the cap when connections are created concurrently', async () => {
            const { account, env } = await seedAccountEnvAndUser({ plan: { connections_max: 1 } });
            const config = await createConfigSeed(env, `concurrent-${Math.random().toString(36).slice(2, 10)}`, 'unauthenticated');

            const attempts = await Promise.allSettled(
                Array.from({ length: 5 }, (_, index) =>
                    connectionService.upsertUnauthConnection(db.knex, {
                        connectionId: `concurrent-connection-${index}`,
                        providerConfigKey: config.unique_key,
                        environment: env
                    })
                )
            );

            expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
            expect(
                attempts.filter((attempt) => attempt.status === 'rejected').every((attempt) => attempt.reason instanceof ConnectionCreationCappedError)
            ).toBe(true);
            await expect(connectionService.countByAccountId(account.id)).resolves.toBe(1);
        });

        it('does not lock uncapped accounts during connection creation', async () => {
            const { account, env } = await seedAccountEnvAndUser({ plan: { connections_max: null } });
            const config = await createConfigSeed(env, `uncapped-${Math.random().toString(36).slice(2, 10)}`, 'unauthenticated');
            const capCheckStarted = Promise.withResolvers<undefined>();
            const continueCapCheck = Promise.withResolvers<undefined>();
            const enforceCreationCap = vi.spyOn(connectionService, 'enforceCreationCap').mockImplementation(async () => {
                capCheckStarted.resolve(undefined);
                await continueCapCheck.promise;
            });

            const connectionCreation = connectionService.upsertUnauthConnection(db.knex, {
                connectionId: 'uncapped-connection',
                providerConfigKey: config.unique_key,
                environment: env
            });

            try {
                await capCheckStarted.promise;
                await db.knex.transaction(async (trx) => {
                    await trx.raw("SET LOCAL lock_timeout = '1s'");
                    await trx.from('_nango_accounts').select('id').where({ id: account.id }).forUpdate().first();
                });
            } finally {
                continueCapCheck.resolve(undefined);
                enforceCreationCap.mockRestore();
            }

            await expect(connectionCreation).resolves.toHaveLength(1);
        });

        it('keeps a metadata update committed while it reconnects', async () => {
            const env = await createEnvironmentSeed();
            const config = await createConfigSeed(env, `unauth-md-${Math.random().toString(36).slice(2, 10)}`, 'unauthenticated');
            const connectionId = `conn-md-${Math.random().toString(36).slice(2, 10)}`;
            const [created] = await connectionService.upsertUnauthConnection(db.knex, {
                connectionId,
                providerConfigKey: config.unique_key,
                metadata: { v: 'before' },
                environment: env
            });

            const checkIfConnectionExists = connectionService.checkIfConnectionExists.bind(connectionService);
            const spy = vi.spyOn(connectionService, 'checkIfConnectionExists').mockImplementation(async (...args) => {
                const existing = await checkIfConnectionExists(...args);
                await connectionService.replaceMetadata([created!.connection.id], { v: 'concurrent' }, db.knex);
                return existing;
            });
            try {
                await connectionService.upsertUnauthConnection(db.knex, { connectionId, providerConfigKey: config.unique_key, environment: env });
            } finally {
                spy.mockRestore();
            }

            const res = await connectionService.getConnection(connectionId, config.unique_key, env.id);
            expect(res.response!.metadata).toEqual({ v: 'concurrent' });
        });
    });

    describe('Metadata simple operations', () => {
        it('Should replace existing metadata, overwriting anything existing', async () => {
            const env = await createEnvironmentSeed();
            await createConfigSeeds(env);

            const connections = await createConnectionSeeds(env);

            const initialMetadata = {
                name: 'test',
                host: 'test'
            };

            const newMetadata = {
                additionalName: 'test23'
            };

            const [connectionId] = connections;
            const connection = getTestConnection({ id: connectionId! });
            await db.knex.transaction(async (trx) => {
                await connectionService.replaceMetadata([connection.id], initialMetadata, trx);
                await connectionService.replaceMetadata([connection.id], newMetadata, trx);
            });

            const dbConnection = await connectionService.getConnectionById(connectionId as number);
            const updatedMetadata = dbConnection?.metadata as Metadata;
            expect(updatedMetadata).toEqual(newMetadata);
        });

        it('Should update metadata and not overwrite', async () => {
            const env = await createEnvironmentSeed();
            await createConfigSeeds(env);

            const connections = await createConnectionSeeds(env);

            const initialMetadata = {
                name: 'test',
                host: 'test'
            };

            const newMetadata = {
                additionalName: 'test23'
            };

            const connectionId = connections[1];
            const dbConnection = (await connectionService.getConnectionById(connectionId as number))!;
            await db.knex.transaction(async (trx) => {
                await connectionService.replaceMetadata([dbConnection.id], initialMetadata, trx);
            });

            const updatedMetadataConnection = (await connectionService.getConnectionById(connectionId as number))!;
            await connectionService.updateMetadata([updatedMetadataConnection], newMetadata);

            const updatedDbConnection = await connectionService.getConnectionById(connectionId as number);
            const updatedMetadata = updatedDbConnection?.metadata as Metadata;
            expect(updatedMetadata).toEqual({ ...initialMetadata, ...newMetadata });
        });
    });

    describe('findConnectionsByMetadataValue', () => {
        it('should match scalar values and set-like values (arrays)', async () => {
            const env = await createEnvironmentSeed();

            const integrationA = await createConfigSeed(env, 'google-calendar-a', 'google-calendar');
            const integrationB = await createConfigSeed(env, 'google-calendar-b', 'google-calendar');

            const scalar = await createConnectionSeed({ env, provider: integrationA.unique_key, metadata: { email: 'user@example.com' } });
            const array = await createConnectionSeed({
                env,
                provider: integrationA.unique_key,
                metadata: { email: ['user@example.com', 'other@example.com'] }
            });
            const otherIntegration = await createConnectionSeed({ env, provider: integrationB.unique_key, metadata: { email: 'user@example.com' } });

            const matches = await connectionService.findConnectionsByMetadataValue({
                metadataProperty: 'email',
                payloadIdentifier: 'user@example.com',
                configId: integrationA.id,
                environmentId: env.id
            });

            const matchedConnectionIds = (matches || []).map((c) => c.connection_id);
            expect(matchedConnectionIds).toEqual(expect.arrayContaining([scalar.connection_id, array.connection_id]));
            expect(matchedConnectionIds).not.toContain(otherIntegration.connection_id);
        });
    });

    describe('upsertAuthConnection', () => {
        it('on conflict merge should persist metadata from the payload, not copy connection_config into metadata', async () => {
            const env = await createEnvironmentSeed();
            const config = (await createConfigSeed(env, `openai-md-${Math.random().toString(36).slice(2, 10)}`, 'openai')) as ProviderConfig;
            const connectionId = `conn-md-${Math.random().toString(36).slice(2, 10)}`;
            const credentials = { type: 'API_KEY' as const, apiKey: 'sk-test-import-key' };

            await connectionService.upsertAuthConnection(db.knex, {
                connectionId,
                providerConfigKey: config.unique_key,
                credentials,
                connectionConfig: { onlyInConfig: 'config-value' },
                metadata: { restletEndpoint: 'https://example.com/rest' },
                config,
                environment: env
            });

            const first = await connectionService.getConnection(connectionId, config.unique_key, env.id);
            expect(first.success).toBe(true);
            expect(first.response!.metadata).toEqual({ restletEndpoint: 'https://example.com/rest' });
            expect((first.response!.connection_config as Record<string, string>)['onlyInConfig']).toBe('config-value');

            await connectionService.upsertAuthConnection(db.knex, {
                connectionId,
                providerConfigKey: config.unique_key,
                credentials,
                connectionConfig: { onlyInConfig: 'updated', extraConfig: 'y' },
                metadata: { otherKey: 42 },
                config,
                environment: env
            });

            const second = await connectionService.getConnection(connectionId, config.unique_key, env.id);
            expect(second.success).toBe(true);
            expect(second.response!.metadata).toEqual({ otherKey: 42 });
            expect(second.response!.metadata).not.toHaveProperty('onlyInConfig');
            expect((second.response!.connection_config as Record<string, unknown>)['onlyInConfig']).toBe('updated');
            expect((second.response!.connection_config as Record<string, unknown>)['extraConfig']).toBe('y');
        });

        it('on conflict merge should leave the stored metadata untouched when none is passed', async () => {
            const env = await createEnvironmentSeed();
            const config = (await createConfigSeed(env, `openai-md-${Math.random().toString(36).slice(2, 10)}`, 'openai')) as ProviderConfig;
            const connectionId = `conn-md-${Math.random().toString(36).slice(2, 10)}`;
            const credentials = { type: 'API_KEY' as const, apiKey: 'sk-test-import-key' };

            const [created] = await connectionService.upsertAuthConnection(db.knex, {
                connectionId,
                providerConfigKey: config.unique_key,
                credentials,
                metadata: { customer: 'acme' },
                config,
                environment: env
            });
            await connectionService.replaceMetadata([created!.connection.id], { customer: 'updated' }, db.knex);

            await connectionService.upsertAuthConnection(db.knex, {
                connectionId,
                providerConfigKey: config.unique_key,
                credentials: { ...credentials, apiKey: 'sk-test-rotated' },
                config,
                environment: env
            });

            const res = await connectionService.getConnection(connectionId, config.unique_key, env.id);
            expect(res.response!.metadata).toEqual({ customer: 'updated' });
        });
    });

    describe('getWebhookUrlOverridesByConnectionIds', () => {
        it('returns overrides keyed by connection_id and omits connections without an override', async () => {
            const env = await createEnvironmentSeed();
            const config = (await createConfigSeed(env, `batch-${Math.random().toString(36).slice(2, 10)}`, 'google')) as ProviderConfig;

            const withOverride = await createConnectionSeed({
                env,
                provider: config.unique_key,
                connectionId: `batch-a-${Math.random().toString(36).slice(2, 10)}`,
                webhook_url_override: 'https://override.example.com/hook'
            });
            const withoutOverride = await createConnectionSeed({
                env,
                provider: config.unique_key,
                connectionId: `batch-b-${Math.random().toString(36).slice(2, 10)}`,
                webhook_url_override: null
            });

            const result = await connectionService.getWebhookUrlOverridesByConnectionIds({
                connectionIds: [withOverride.connection_id, withoutOverride.connection_id],
                provider_config_key: config.unique_key,
                environment_id: env.id
            });

            expect(result.size).toBe(1);
            expect(result.get(withOverride.connection_id)).toBe('https://override.example.com/hook');
            expect(result.has(withoutOverride.connection_id)).toBe(false);
        });

        it('omits connection ids that do not exist', async () => {
            const env = await createEnvironmentSeed();
            const config = (await createConfigSeed(env, `batch-${Math.random().toString(36).slice(2, 10)}`, 'google')) as ProviderConfig;
            const existing = await createConnectionSeed({
                env,
                provider: config.unique_key,
                connectionId: `batch-c-${Math.random().toString(36).slice(2, 10)}`,
                webhook_url_override: 'https://override.example.com/hook'
            });

            const result = await connectionService.getWebhookUrlOverridesByConnectionIds({
                connectionIds: [existing.connection_id, 'does-not-exist'],
                provider_config_key: config.unique_key,
                environment_id: env.id
            });

            expect(result.size).toBe(1);
            expect(result.has('does-not-exist')).toBe(false);
            expect(result.get(existing.connection_id)).toBe('https://override.example.com/hook');
        });

        it('does not return a connection sharing the id under a different integration', async () => {
            const env = await createEnvironmentSeed();
            const configA = (await createConfigSeed(env, `batch-a-${Math.random().toString(36).slice(2, 10)}`, 'google')) as ProviderConfig;
            const configB = (await createConfigSeed(env, `batch-b-${Math.random().toString(36).slice(2, 10)}`, 'notion')) as ProviderConfig;

            const inA = await createConnectionSeed({
                env,
                provider: configA.unique_key,
                connectionId: `shared-${Math.random().toString(36).slice(2, 10)}`,
                webhook_url_override: 'https://a.example.com/hook'
            });
            await createConnectionSeed({
                env,
                provider: configB.unique_key,
                connectionId: inA.connection_id,
                webhook_url_override: 'https://b.example.com/hook'
            });

            const result = await connectionService.getWebhookUrlOverridesByConnectionIds({
                connectionIds: [inA.connection_id],
                provider_config_key: configA.unique_key,
                environment_id: env.id
            });

            expect(result.size).toBe(1);
            expect(result.get(inA.connection_id)).toBe('https://a.example.com/hook');
        });

        it('returns an empty map when no connection ids are requested', async () => {
            const env = await createEnvironmentSeed();
            const config = (await createConfigSeed(env, `batch-${Math.random().toString(36).slice(2, 10)}`, 'google')) as ProviderConfig;

            const result = await connectionService.getWebhookUrlOverridesByConnectionIds({
                connectionIds: [],
                provider_config_key: config.unique_key,
                environment_id: env.id
            });

            expect(result.size).toBe(0);
        });
    });

    describe('getConnectionWithDetails', () => {
        it('returns a decrypted connection with its provider and active errors', async () => {
            const env = await createEnvironmentSeed();
            await createConfigSeed(env, 'notion', 'notion');
            const connection = await createConnectionSeed({ env, provider: 'notion', rawCredentials: { type: 'API_KEY', apiKey: 'secret' } });
            await errorNotificationService.auth.create({
                type: 'auth',
                action: 'connection_test',
                connection_id: connection.id,
                log_id: 'log-id',
                active: true
            });

            const result = await connectionService.getConnectionWithDetails({
                environmentId: env.id,
                connectionId: connection.connection_id,
                providerConfigKey: 'notion'
            });

            expect(result.isOk()).toBe(true);
            if (result.isOk()) {
                expect(result.value).toMatchObject({
                    provider: 'notion',
                    endUser: null,
                    activeLogs: [{ type: 'auth', log_id: 'log-id' }],
                    connection: {
                        connection_id: connection.connection_id,
                        provider_config_key: 'notion',
                        credentials: { type: 'API_KEY', apiKey: 'secret' }
                    }
                });
            }
        });

        it('returns an error when the connection does not exist', async () => {
            const env = await createEnvironmentSeed();
            await createConfigSeed(env, 'notion', 'notion');

            const result = await connectionService.getConnectionWithDetails({
                environmentId: env.id,
                connectionId: 'missing',
                providerConfigKey: 'notion'
            });

            expect(result.isErr()).toBe(true);
            if (result.isErr()) {
                expect(result.error.type).toBe('unknown_connection');
            }
        });

        it('does not select or decrypt credentials when they are excluded', async () => {
            const env = await createEnvironmentSeed();
            await createConfigSeed(env, 'notion', 'notion');
            const connection = await createConnectionSeed({
                env,
                provider: 'notion',
                rawCredentials: { type: 'API_KEY', apiKey: 'secret' },
                connectionConfig: { safe: 'value' }
            });
            await db.knex
                .from('_nango_connections')
                .where({ id: connection.id })
                .update({
                    credentials: { encrypted_credentials: 'invalid-ciphertext' },
                    credentials_iv: 'invalid-iv',
                    credentials_tag: 'invalid-tag'
                });

            const result = await connectionService.getConnectionWithDetails({
                environmentId: env.id,
                connectionId: connection.connection_id,
                providerConfigKey: 'notion',
                includeCredentials: false
            });

            expect(result.isOk()).toBe(true);
            if (result.isOk()) {
                expect(result.value.connection).not.toHaveProperty('credentials');
                expect(result.value.connection).toMatchObject({
                    connection_id: connection.connection_id,
                    provider_config_key: 'notion',
                    connection_config: { safe: 'value' }
                });
            }
        });
    });

    describe('listConnections', () => {
        it('should return all connections', async () => {
            const env = await createEnvironmentSeed();

            await createConfigSeed(env, 'google', 'google');
            await createConfigSeed(env, 'notion', 'notion');

            const google = await createConnectionSeed({ env, provider: 'google' });
            const notion = await createConnectionSeed({ env, provider: 'notion' });

            const dbConnections = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id
            });

            const connectionIds = dbConnections.map((c) => c.connection.connection_id);
            expect(connectionIds).toEqual([notion.connection_id, google.connection_id]);
        });

        it('should paginate', async () => {
            const env = await createEnvironmentSeed();

            await createConfigSeed(env, 'google', 'google');
            await createConfigSeed(env, 'notion', 'notion');

            const google = await createConnectionSeed({ env, provider: 'google' });
            const notion = await createConnectionSeed({ env, provider: 'notion' });
            await createConnectionSeed({ env, provider: 'notion' });
            await createConnectionSeed({ env, provider: 'notion' });

            const dbConnections = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                limit: 2,
                page: 1
            });

            const connectionIds = dbConnections.map((c) => c.connection.connection_id);
            expect(connectionIds).toEqual([notion.connection_id, google.connection_id]);
        });

        it('should filter connections by integration id', async () => {
            const env = await createEnvironmentSeed();

            await createConfigSeed(env, 'google', 'google');
            await createConfigSeed(env, 'notion', 'notion');
            const google = await createConnectionSeed({ env, provider: 'google' });
            await createConnectionSeed({ env, provider: 'notion' });

            const dbConnections = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                integrationIds: ['google']
            });

            const connectionIds = dbConnections.map((c) => c.connection.connection_id);
            expect(connectionIds).toEqual([google.connection_id]);
        });

        it('should filter connections by connection id', async () => {
            const env = await createEnvironmentSeed();

            await createConfigSeed(env, 'notion', 'notion');

            const notion = await createConnectionSeed({ env, provider: 'notion' });
            await createConnectionSeed({ env, provider: 'notion' });

            const dbConnections = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                connectionId: notion.connection_id
            });

            const connectionIds = dbConnections.map((c) => c.connection.connection_id);
            expect(connectionIds).toEqual([notion.connection_id]);
        });

        it('should filter connections by search', async () => {
            const env = await createEnvironmentSeed();

            await createConfigSeed(env, 'notion', 'notion');

            const notion = await createConnectionSeed({ env, provider: 'notion' });
            await createConnectionSeed({ env, provider: 'notion' });

            const dbConnections = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                search: notion.connection_id
            });

            const connectionIds = dbConnections.map((c) => c.connection.connection_id);
            expect(connectionIds).toEqual([notion.connection_id]);
        });

        it('should filter connections by end user', async () => {
            const { account, env } = await seedAccountEnvAndUser();
            const otherEnv = await createEnvironmentSeed(account.id);

            await createConfigSeed(env, 'notion', 'notion');
            await createConfigSeed(otherEnv, 'notion', 'notion');

            const endUser = await createEndUser({ account, environment: env });
            const otherEndUser = await createEndUser({ account, environment: env });
            const copiedEndUser = await createEndUser({ account, environment: otherEnv });

            const first = await createConnectionSeed({ env, provider: 'notion', endUser });
            const second = await createConnectionSeed({ env, provider: 'notion', endUser });
            await createConnectionSeed({ env, provider: 'notion', endUser: otherEndUser });
            await createConnectionSeed({ env, provider: 'notion' });
            await createConnectionSeed({ env: otherEnv, provider: 'notion', endUser: copiedEndUser });
            const copied = await createConnectionSeed({ env, provider: 'notion', endUser: copiedEndUser });

            const byCopiedEndUser = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                endUserId: copiedEndUser.endUserId
            });
            expect(byCopiedEndUser.map((c) => c.connection.connection_id)).toEqual([copied.connection_id]);

            const byEndUser = await connectionService.listConnections({ accountId: env.account_id, environmentId: env.id, endUserId: endUser.endUserId });
            expect(byEndUser.map((c) => c.connection.connection_id)).toEqual([second.connection_id, first.connection_id]);
            expect(byEndUser[0]?.end_user?.end_user_id).toBe(endUser.endUserId);

            const organizationId = endUser.organization?.organizationId;
            expect(organizationId).toBeDefined();
            const withOrganization = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                endUserId: endUser.endUserId,
                endUserOrganizationId: organizationId
            });
            expect(withOrganization.map((c) => c.connection.connection_id)).toEqual([second.connection_id, first.connection_id]);

            const withSearch = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                endUserId: endUser.endUserId,
                search: first.connection_id
            });
            expect(withSearch.map((c) => c.connection.connection_id)).toEqual([first.connection_id]);

            const unknown = await connectionService.listConnections({ accountId: env.account_id, environmentId: env.id, endUserId: 'unknown' });
            expect(unknown).toEqual([]);
        });

        it('should return connections with errors', async () => {
            const env = await createEnvironmentSeed();

            await createConfigSeed(env, 'notion', 'notion');

            const notionError = await createConnectionSeed({ env, provider: 'notion' });
            await errorNotificationService.auth.create({
                type: 'auth',
                action: 'connection_test',
                connection_id: notionError.id,
                log_id: Math.random().toString(36).substring(7),
                active: true
            });
            await createConnectionSeed({ env, provider: 'notion' });

            const dbConnections = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                withError: true
            });

            const connectionIds = dbConnections.map((c) => c.connection.connection_id);
            expect(connectionIds).toEqual([notionError.connection_id]);
        });

        it('should filter connections by tags', async () => {
            const env = await createEnvironmentSeed();

            await createConfigSeed(env, 'notion', 'notion');

            const tagged = await createConnectionSeed({ env, provider: 'notion', tags: { team: 'backend', region: 'us' } });
            await createConnectionSeed({ env, provider: 'notion', tags: { team: 'frontend', region: 'eu' } });
            await createConnectionSeed({ env, provider: 'notion', tags: {} });

            const dbConnections = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                tags: { team: 'backend' }
            });

            const connectionIds = dbConnections.map((c) => c.connection.connection_id);
            expect(connectionIds).toEqual([tagged.connection_id]);
        });

        it('should return connections without errors', async () => {
            const env = await createEnvironmentSeed();

            await createConfigSeed(env, 'notion', 'notion');

            const notionError = await createConnectionSeed({ env, provider: 'notion' });
            await errorNotificationService.auth.create({
                type: 'auth',
                action: 'connection_test',
                connection_id: notionError.id,
                log_id: Math.random().toString(36).substring(7),
                active: true
            });
            const notionOK = await createConnectionSeed({ env, provider: 'notion' });

            const dbConnections = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                withError: false
            });

            const connectionIds = dbConnections.map((c) => c.connection.connection_id);
            expect(connectionIds).toEqual([notionOK.connection_id]);
        });

        it('should filter errored connections before pagination', async () => {
            const env = await createEnvironmentSeed();

            await createConfigSeed(env, 'notion', 'notion');

            // Create 10 connections, every other one with errors (5 with errors, 5 without)
            const erroredConnections = [];
            for (let i = 0; i < 10; i++) {
                const conn = await createConnectionSeed({ env, provider: 'notion' });

                if (i % 2 === 0) {
                    await errorNotificationService.auth.create({
                        type: 'auth',
                        action: 'connection_test',
                        connection_id: conn.id,
                        log_id: Math.random().toString(36).substring(7),
                        active: true
                    });
                    erroredConnections.push(conn);
                }
            }

            // Get a single page with limit 5 and withError=true
            // This should return all 5 errored connections, not just the first 5 connections
            const page = await connectionService.listConnections({
                accountId: env.account_id,
                environmentId: env.id,
                withError: true,
                limit: 5,
                page: 0
            });

            // Verify we got all 5 errored connections on the first page
            expect(page.length).toBe(5);

            const returnedConnectionIds = page.map((c) => c.connection.connection_id).sort();
            const expectedErroredConnectionIds = erroredConnections.map((c) => c.connection_id).sort();
            expect(returnedConnectionIds).toEqual(expectedErroredConnectionIds);

            // Verify all returned connections have errors
            for (const conn of page) {
                expect(conn.active_logs).toBeDefined();
                expect(Array.isArray(conn.active_logs)).toBe(true);
                expect(conn.active_logs.length).toBeGreaterThan(0);
            }
        });
    });

    describe('count', () => {
        it('return total and error counts', async () => {
            const env = await createEnvironmentSeed();

            const config = await createConfigSeed(env, 'notion', 'notion');

            await createConnectionSeed({ env, provider: 'notion' });

            const notionAuthError = await createConnectionSeed({ env, provider: 'notion' });
            await errorNotificationService.auth.create({
                type: 'auth',
                action: 'connection_test',
                connection_id: notionAuthError.id,
                log_id: Math.random().toString(36).substring(7),
                active: true
            });

            const notionSyncError = await createConnectionSeed({ env, provider: 'notion' });
            const sync = await createSyncSeeds({
                connectionId: notionSyncError.id,
                environment_id: env.id,
                nango_config_id: config.id!,
                sync_name: 'test'
            });
            await errorNotificationService.sync.create({
                type: 'sync',
                action: 'sync_test',
                connection_id: notionSyncError.id,
                log_id: Math.random().toString(36).substring(7),
                active: true,
                sync_id: sync.sync.id
            });

            const countResult = await connectionService.count({ environmentId: env.id });
            const count = countResult.unwrap();

            expect(count.total).toBe(3);
            expect(count.withAuthError).toBe(1);
            expect(count.withSyncError).toBe(1);
            expect(count.withError).toBe(2);
        });
    });

    describe('paginate', () => {
        it('should paginate through connections', async () => {
            const env = await createEnvironmentSeed();

            await createConfigSeed(env, 'notion', 'notion');

            const connection1 = await createConnectionSeed({ env, provider: 'notion' });
            const connection2 = await createConnectionSeed({ env, provider: 'notion' });
            const connection3 = await createConnectionSeed({ env, provider: 'notion' });
            const connectionIds = [connection1.id, connection2.id, connection3.id];

            const paginatedConnections: number[] = [];
            for await (const res of connectionService.paginateConnections({ connectionIds, batchSize: 2 })) {
                if (res.isErr()) {
                    throw res.error;
                }
                for (const c of res.value) {
                    paginatedConnections.push(c.connection.id);
                }
            }

            expect(paginatedConnections).toEqual(connectionIds);

            const metricCountsBefore = (await connectionService.countMetric()).unwrap();
            const countBefore = Number(metricCountsBefore.find((row) => Number(row.accountId) === env.account_id)?.count ?? 0);
            expect(countBefore).toBeGreaterThanOrEqual(3);

            await environmentService.softDelete(db.knex, { environmentId: env.id });

            const afterSoftDelete: number[] = [];
            for await (const res of connectionService.paginateConnections({ connectionIds, batchSize: 2 })) {
                if (res.isErr()) {
                    throw res.error;
                }
                for (const c of res.value) {
                    afterSoftDelete.push(c.connection.id);
                }
            }
            expect(afterSoftDelete).toEqual([]);

            const metricCountsAfter = (await connectionService.countMetric()).unwrap();
            const countAfter = Number(metricCountsAfter.find((row) => Number(row.accountId) === env.account_id)?.count ?? 0);
            expect(countAfter).toBe(countBefore - 3);
        });
    });

    describe('markConnectionAuthFailed', () => {
        it('should set refresh_exhausted and clear last_refresh_success', async () => {
            const env = await createEnvironmentSeed();
            const config = await createConfigSeed(env, 'test-auth-failed', 'google');
            const connection = await createConnectionSeed({ env, provider: config.unique_key });

            await connectionService.markConnectionAuthFailed({ id: connection.id });

            const updated = await connectionService.getConnectionById(connection.id);
            expect(updated?.refresh_exhausted).toBe(true);
            expect(updated?.last_refresh_success).toBeNull();
            expect(updated?.last_refresh_failure).not.toBeNull();
        });
    });

    describe('getStaleConnections', () => {
        it('should merge shared credentials into the integration for a preprovisioned provider config', async () => {
            const env = await createEnvironmentSeed();
            const config = await createPreprovisionedProviderConfigSeed(env, `preprovisioned-${Math.random().toString(36).slice(2, 10)}`, 'google');
            const connection = await createConnectionSeed({ env, provider: config.unique_key });

            await db.knex('_nango_connections').where({ id: connection.id }).update({ last_fetched_at: null });

            const sharedCredentials = await db.knex('providers_shared_credentials').where({ id: config.shared_credentials_id }).first();

            const staleConnections = await connectionService.getStaleConnections({ days: 1, limit: 5000 });
            const match = staleConnections.find((row) => row.connection.id === connection.id);

            expect(match).toBeDefined();
            expect(match?.integration.oauth_client_id).toBe(sharedCredentials.credentials.oauth_client_id);
            expect(match?.integration.oauth_client_secret).toBe(sharedCredentials.credentials.oauth_client_secret);

            await environmentService.softDelete(db.knex, { environmentId: env.id });
            const staleAfterSoftDelete = await connectionService.getStaleConnections({ days: 1, limit: 5000 });
            expect(staleAfterSoftDelete.find((row) => row.connection.id === connection.id)).toBeUndefined();
        });
    });
});
