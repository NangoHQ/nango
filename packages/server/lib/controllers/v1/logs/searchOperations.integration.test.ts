import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { logContextGetter, searchOperationsTypes } from '@nangohq/logs';
import { seeders } from '@nangohq/shared';

import { isSuccess, runServer, shouldBeProtected, shouldRequireQueryEnv } from '../../../utils/tests.js';

let api: Awaited<ReturnType<typeof runServer>>;
describe('POST /logs/operations', () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    it('should be protected', async () => {
        // @ts-expect-error missing body on purpose
        const res = await api.fetch('/api/v1/logs/operations', { method: 'POST', query: { env: 'dev' } });

        shouldBeProtected(res);
    });

    it('should enforce env query params', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        // @ts-expect-error missing query on purpose
        const res = await api.fetch('/api/v1/logs/operations', { method: 'POST', token: apiKey.secret });

        shouldRequireQueryEnv(res);
    });

    it('should validate body', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch('/api/v1/logs/operations', {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            // @ts-expect-error on purpose
            body: { limit: 'a', foo: 'bar' }
        });

        expect(res.json).toStrictEqual({
            error: {
                code: 'invalid_body',
                errors: [
                    {
                        code: 'invalid_type',
                        message: 'Invalid input: expected number, received string',
                        path: ['limit']
                    },
                    {
                        code: 'unrecognized_keys',
                        message: 'Unrecognized key: "foo"',
                        path: []
                    }
                ]
            }
        });
        expect(res.res.status).toBe(400);
    });

    it('should search logs and get empty results', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch('/api/v1/logs/operations', {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { limit: 10 }
        });

        isSuccess(res.json);
        expect(res.res.status).toBe(200);
        expect(res.json).toStrictEqual<typeof res.json>({
            data: [],
            pagination: { total: 0, cursor: null }
        });
    });

    it('should search logs and get one result', async () => {
        const { env, account, apiKey } = await seeders.seedAccountEnvAndUser();

        const logCtx = await logContextGetter.create({ operation: { type: 'auth', action: 'create_connection' } }, { account, environment: env });
        await logCtx.info('test info');
        await logCtx.success();

        const res = await api.fetch('/api/v1/logs/operations', {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { limit: 10 }
        });

        isSuccess(res.json);
        expect(res.res.status).toBe(200);
        expect(res.json).toStrictEqual<typeof res.json>({
            data: [
                {
                    accountId: env.account_id,
                    accountName: account.name,
                    createdAt: expect.toBeIsoDate(),
                    endedAt: expect.toBeIsoDate(),
                    environmentId: env.id,
                    environmentName: 'dev',
                    expiresAt: expect.toBeIsoDate(),
                    id: logCtx.id,
                    level: 'info',
                    message: 'Connection created',
                    operation: {
                        type: 'auth',
                        action: 'create_connection'
                    },
                    source: 'internal',
                    startedAt: expect.toBeIsoDate(),
                    state: 'success',
                    type: 'operation',
                    updatedAt: expect.toBeIsoDate()
                }
            ],
            pagination: { total: 1, cursor: null }
        });
    });

    it('should filter by an operation type that has no dedicated column', async () => {
        const { env, account, apiKey } = await seeders.seedAccountEnvAndUser();

        const logCtx = await logContextGetter.create({ operation: { type: 'agent_session', action: 'create' } }, { account, environment: env });
        await logCtx.success();
        const other = await logContextGetter.create({ operation: { type: 'auth', action: 'create_connection' } }, { account, environment: env });
        await other.success();

        const res = await api.fetch('/api/v1/logs/operations', {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { limit: 10, types: ['agent_session'] }
        });

        isSuccess(res.json);
        expect(res.res.status).toBe(200);
        expect(res.json.data.map((op) => op.id)).toStrictEqual([logCtx.id]);
    });

    it('should return only the requested ids, whatever their state', async () => {
        const { env, account, apiKey } = await seeders.seedAccountEnvAndUser();

        const running = await logContextGetter.create({ operation: { type: 'auth', action: 'create_connection' } }, { account, environment: env });
        await running.start();
        const finished = await logContextGetter.create({ operation: { type: 'auth', action: 'create_connection' } }, { account, environment: env });
        await finished.failed();
        const other = await logContextGetter.create({ operation: { type: 'auth', action: 'create_connection' } }, { account, environment: env });
        await other.success();

        const res = await api.fetch('/api/v1/logs/operations', {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { limit: 10, ids: [running.id, finished.id] }
        });

        isSuccess(res.json);
        expect(res.res.status).toBe(200);
        expect(res.json.data.map((op) => [op.id, op.state]).sort()).toStrictEqual(
            [
                [running.id, 'running'],
                [finished.id, 'failed']
            ].sort()
        );
    });

    it('should accept every type it offers at once', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch('/api/v1/logs/operations', {
            method: 'POST',
            query: { env: 'dev' },
            token: apiKey.secret,
            body: { limit: 10, types: searchOperationsTypes }
        });

        isSuccess(res.json);
        expect(res.res.status).toBe(200);
    });

    it('should search logs and not return results from an other account', async () => {
        const { account, env } = await seeders.seedAccountEnvAndUser();
        const env2 = await seeders.seedAccountEnvAndUser();

        const logCtx = await logContextGetter.create({ operation: { type: 'auth', action: 'create_connection' } }, { account, environment: env });
        await logCtx.info('test info');
        await logCtx.success();

        const res = await api.fetch('/api/v1/logs/operations', {
            method: 'POST',
            query: { env: 'dev' },
            token: env2.apiKey.secret,
            body: { limit: 10 }
        });

        isSuccess(res.json);
        expect(res.res.status).toBe(200);
        expect(res.json).toStrictEqual<typeof res.json>({
            data: [],
            pagination: { total: 0, cursor: null }
        });
    });
});
