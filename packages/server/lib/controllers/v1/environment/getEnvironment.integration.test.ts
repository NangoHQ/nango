import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import db from '@nangohq/database';
import { environmentService, seeders } from '@nangohq/shared';

import { envs } from '../../../env.js';
import { authenticateUser, isSuccess, runServer, shouldBeProtected, shouldRequireSessionEnv } from '../../../utils/tests.js';

const route = '/api/v1/environments/current';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });

    afterAll(() => {
        api.server.close();
    });

    it('should be protected', async () => {
        // @ts-expect-error query params are required
        const res = await api.fetch(route, { method: 'GET', query: { env: 'dev' } });

        shouldBeProtected(res);
    });

    it('should enforce env query params', async () => {
        const { user } = await seeders.seedAccountEnvAndUser();
        const session = await authenticateUser(api, user);

        const res = await api.fetch(route, {
            method: 'GET',
            session
        });

        shouldRequireSessionEnv(res);
    });

    it('should return environment and account data', async () => {
        const { env, account, user } = await seeders.seedAccountEnvAndUser();
        const session = await authenticateUser(api, user);

        const res = await api.fetch(route, {
            method: 'GET',
            // @ts-expect-error query params are required
            query: { env: env.name },
            session
        });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json).toMatchObject({
            environmentAndAccount: {
                environment: expect.objectContaining({
                    name: env.name
                }),
                env_variables: [],
                uuid: account.uuid,
                name: account.name,
                email: user.email,
                slack_notifications_channel: ''
            }
        });
        // NAN-5088: webhook signing key should be present
        expect(res.json.environmentAndAccount.webhook_signing_key).toBeTruthy();
    });

    it('should redact webhook_signing_key for production_support on prod environment', async () => {
        const { env, user } = await seeders.seedAccountEnvAndUser({ plan: { has_rbac: true } });
        // Make it a production environment
        await db.knex('_nango_environments').where({ id: env.id }).update({ is_production: true });
        // Change user role to production_support
        await db.knex('_nango_users').where({ id: user.id }).update({ role: 'production_support' });

        const session = await authenticateUser(api, user);
        const res = await api.fetch(route, {
            method: 'GET',
            // @ts-expect-error query params are required
            query: { env: env.name },
            session
        });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.environmentAndAccount.webhook_signing_key).toBeNull();
    });

    it('should mask variable values, the HMAC key and OTLP headers for a role that cannot read them', async () => {
        const { env, user } = await seeders.seedAccountEnvAndUser({ plan: { has_rbac: true } });
        await environmentService.editEnvironmentVariable(env.id, [{ name: 'API_TOKEN', value: 'super-secret' }]);
        await db
            .knex('_nango_environments')
            .where({ id: env.id })
            .update({
                hmac_key: 'hmac-secret-1234',
                otlp_settings: { endpoint: 'https://otel.example.com', headers: { Authorization: 'Bearer otel-secret' } }
            });
        await db
            .knex('_nango_users')
            .where({ id: user.id })
            .update({ role: null, environment_roles: JSON.stringify([{ role: 'environment_viewer', environments: [env.id] }]) });

        const session = await authenticateUser(api, user);
        const res = await api.fetch(route, {
            method: 'GET',
            // @ts-expect-error query params are required
            query: { env: env.name },
            session
        });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.environmentAndAccount.env_variables).toStrictEqual([{ name: 'API_TOKEN', value: '****' }]);
        expect(res.json.environmentAndAccount.webhook_signing_key).toBeNull();
        expect(res.json.environmentAndAccount.environment.hmac_key).toBe('****1234');
        expect(res.json.environmentAndAccount.environment.otlp_settings).toStrictEqual({
            endpoint: 'https://otel.example.com',
            headers: { Authorization: '****' }
        });
    });

    it('should return variable values but mask the environment keys for a reader', async () => {
        const { env, user } = await seeders.seedAccountEnvAndUser({ plan: { has_rbac: true } });
        await environmentService.editEnvironmentVariable(env.id, [{ name: 'API_TOKEN', value: 'super-secret' }]);
        await db
            .knex('_nango_environments')
            .where({ id: env.id })
            .update({
                hmac_key: 'hmac-secret-1234',
                otlp_settings: { endpoint: 'https://otel.example.com', headers: { Authorization: 'Bearer otel-secret' } }
            });
        await db
            .knex('_nango_users')
            .where({ id: user.id })
            .update({ role: null, environment_roles: JSON.stringify([{ role: 'environment_reader', environments: [env.id] }]) });

        const session = await authenticateUser(api, user);
        const res = await api.fetch(route, {
            method: 'GET',
            // @ts-expect-error query params are required
            query: { env: env.name },
            session
        });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.environmentAndAccount.env_variables).toStrictEqual([{ name: 'API_TOKEN', value: 'super-secret' }]);
        expect(res.json.environmentAndAccount.webhook_signing_key).toBeNull();
        expect(res.json.environmentAndAccount.environment.hmac_key).toBe('****1234');
        expect(res.json.environmentAndAccount.environment.otlp_settings?.headers).toStrictEqual({ Authorization: '****' });
    });

    it('should return variable values and the environment keys for an environment admin', async () => {
        const { env, user } = await seeders.seedAccountEnvAndUser({ plan: { has_rbac: true } });
        await environmentService.editEnvironmentVariable(env.id, [{ name: 'API_TOKEN', value: 'super-secret' }]);
        await db
            .knex('_nango_environments')
            .where({ id: env.id })
            .update({
                hmac_key: 'hmac-secret-1234',
                otlp_settings: { endpoint: 'https://otel.example.com', headers: { Authorization: 'Bearer otel-secret' } }
            });
        await db
            .knex('_nango_users')
            .where({ id: user.id })
            .update({ role: null, environment_roles: JSON.stringify([{ role: 'environment_admin', environments: [env.id] }]) });

        const session = await authenticateUser(api, user);
        const res = await api.fetch(route, {
            method: 'GET',
            // @ts-expect-error query params are required
            query: { env: env.name },
            session
        });

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.environmentAndAccount.env_variables).toStrictEqual([{ name: 'API_TOKEN', value: 'super-secret' }]);
        expect(res.json.environmentAndAccount.webhook_signing_key).toBeTruthy();
        expect(res.json.environmentAndAccount.environment.hmac_key).toBe('hmac-secret-1234');
        expect(res.json.environmentAndAccount.environment.otlp_settings?.headers).toStrictEqual({ Authorization: 'Bearer otel-secret' });
    });

    describe('slack_notifications_channel', () => {
        let adminProdEnv: Awaited<ReturnType<typeof seeders.createEnvironmentSeed>>;
        let originalAdminUUID: string | undefined;

        beforeAll(async () => {
            const { account: adminAccount } = await seeders.seedAccountEnvAndUser();
            adminProdEnv = await seeders.createEnvironmentSeed(adminAccount.id, 'prod');
            await seeders.createConfigSeed(adminProdEnv, 'slack', 'slack');
            (envs as any).NANGO_ADMIN_UUID = adminAccount.uuid;
        });

        beforeEach(() => {
            originalAdminUUID = envs.NANGO_ADMIN_UUID;
        });

        afterEach(() => {
            (envs as any).NANGO_ADMIN_UUID = originalAdminUUID;
        });

        it('should return channel using new ID-based connection', async () => {
            const { account: customerAccount, env: customerEnv, user } = await seeders.seedAccountEnvAndUser();
            await db.knex('_nango_environments').where({ id: customerEnv.id }).update({ slack_notifications: true });

            await seeders.createConnectionSeed({
                env: adminProdEnv,
                provider: 'slack',
                connectionId: `account-${customerAccount.uuid}-${customerEnv.id}`,
                connectionConfig: { 'incoming_webhook.channel': '#new-format-alerts' }
            });

            const session = await authenticateUser(api, user);
            const res = await api.fetch(route, {
                method: 'GET',
                // @ts-expect-error query params are required
                query: { env: customerEnv.name },
                session
            });

            expect(res.res.status).toBe(200);
            isSuccess(res.json);
            expect(res.json.environmentAndAccount.slack_notifications_channel).toBe('#new-format-alerts');
        });
    });
});
