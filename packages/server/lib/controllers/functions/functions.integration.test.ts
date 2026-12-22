import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { sandboxApiKeyService } from '@nangohq/sandbox';
import { catalogStore, customerKeyService, remoteFileService, seeders, updatePlanByTeam } from '@nangohq/shared';

import { isError, isSuccess, runServer, shouldBeProtected } from '../../utils/tests.js';

import type { DBFunctionDeployment, DBFunctionDryrun } from '@nangohq/sandbox';
import type { ApiKeyScope, FunctionSource, ScriptTypeLiteral } from '@nangohq/types';

let api: Awaited<ReturnType<typeof runServer>>;
const asyncJobsTableName = 'function_async_jobs';

async function seedAccount(scopes?: ApiKeyScope[]) {
    const seed = await seeders.seedAccountEnvAndUser();
    if (scopes) {
        await db.knex('customer_keys').where('id', seed.apiKey.id).update({ scopes });
    }
    return seed;
}

async function createApiKeyWithScopes(seed: Awaited<ReturnType<typeof seedAccount>>, scopes: string[]) {
    const key = await customerKeyService.createApiKey(db.knex, {
        accountId: seed.account.id,
        environmentId: seed.env.id,
        displayName: `test-${randomUUID()}`,
        scopes
    });

    return key.unwrap();
}

async function createDryrunSeed({
    environmentId,
    functionType = 'sync',
    sandboxId,
    startedAt,
    executionTimeoutAt
}: {
    environmentId: number;
    functionType?: 'action' | 'sync';
    sandboxId?: string | undefined;
    startedAt?: Date | undefined;
    executionTimeoutAt?: Date | undefined;
}): Promise<DBFunctionDryrun> {
    const rows = (await db
        .knex(asyncJobsTableName)
        .insert({
            environment_id: environmentId,
            job_type: 'dryrun',
            request: {
                integration_id: 'github',
                function_name: 'function',
                function_type: functionType,
                code: 'export default {}',
                connection_id: 'conn'
            },
            status: 'running',
            ...(sandboxId ? { sandbox_id: sandboxId } : {}),
            ...(startedAt ? { started_at: startedAt } : {}),
            ...(executionTimeoutAt ? { execution_timeout_at: executionTimeoutAt } : {})
        })
        .returning('*')) as DBFunctionDryrun[];

    const row = rows[0];
    if (!row) {
        throw new Error('Failed to create dryrun seed');
    }

    return row;
}

async function createDeploymentSeed({
    environmentId,
    functionType = 'sync',
    sandboxId,
    startedAt,
    executionTimeoutAt
}: {
    environmentId: number;
    functionType?: 'action' | 'sync';
    sandboxId?: string | undefined;
    startedAt?: Date | undefined;
    executionTimeoutAt?: Date | undefined;
}): Promise<DBFunctionDeployment> {
    const rows = (await db
        .knex(asyncJobsTableName)
        .insert({
            environment_id: environmentId,
            job_type: 'deployment',
            request: {
                type: 'function',
                integration_id: 'github',
                function_name: 'syncIssues',
                function_type: functionType,
                code: 'export default {}',
                allow_destructive: false
            },
            status: 'running',
            ...(sandboxId ? { sandbox_id: sandboxId } : {}),
            ...(startedAt ? { started_at: startedAt } : {}),
            ...(executionTimeoutAt ? { execution_timeout_at: executionTimeoutAt } : {})
        })
        .returning('*')) as DBFunctionDeployment[];

    const row = rows[0];
    if (!row) {
        throw new Error('Failed to create deployment seed');
    }

    return row;
}

async function createExistingFunctionConfig({
    environmentId,
    configId,
    functionName,
    functionType = 'sync',
    source = 'repo'
}: {
    environmentId: number;
    configId: number;
    functionName: string;
    functionType?: ScriptTypeLiteral;
    source?: FunctionSource;
}) {
    const now = new Date();

    await db.knex('_nango_sync_configs').insert({
        environment_id: environmentId,
        nango_config_id: configId,
        sync_name: functionName,
        type: functionType,
        source,
        file_location: 'file_location',
        version: '1',
        models: [],
        active: true,
        runs: 'runs',
        track_deletes: false,
        auto_start: false,
        webhook_subscriptions: [],
        enabled: true,
        created_at: now,
        updated_at: now
    });
}

describe('functions public API', () => {
    beforeAll(async () => {
        api = await runServer();
    });

    afterAll(() => {
        api.server.close();
    });

    it('protects POST /functions/compile', async () => {
        const res = await api.fetch('/functions/compile', {
            method: 'POST',
            body: {
                code: 'export default {}'
            }
        });

        shouldBeProtected(res);
    });

    it('rejects POST /functions/dryruns without dryrun scope', async () => {
        const seed = await seedAccount();
        const apiKey = await createApiKeyWithScopes(seed, ['environment:connections:read']);

        const res = await api.fetch('/functions/dryruns', {
            method: 'POST',
            token: apiKey.secret,
            body: {
                integration_id: 'github',
                function_type: 'sync',
                code: 'export default {}',
                connection_id: 'missing-connection'
            }
        });

        expect(res.res.status).toBe(403);
        expect(res.json).toStrictEqual({
            error: {
                code: 'forbidden',
                message: 'Insufficient scope. Required: environment:functions:dryrun'
            }
        });
    });

    it('rejects POST /functions/deployments without deploy scope', async () => {
        const seed = await seedAccount();
        const apiKey = await createApiKeyWithScopes(seed, ['environment:functions:dryrun']);

        const res = await api.fetch('/functions/deployments', {
            method: 'POST',
            token: apiKey.secret,
            body: {
                type: 'function',
                integration_id: 'github',
                function_name: 'syncIssues',
                function_type: 'sync',
                code: 'export default {}'
            }
        });

        expect(res.res.status).toBe(403);
        expect(res.json).toStrictEqual({
            error: {
                code: 'forbidden',
                message: 'Insufficient scope. Required: environment:deploy'
            }
        });
    });

    it('requires compile scope on POST /functions/compile', async () => {
        const { apiKey } = await seedAccount(['environment:mcp']);

        const res = await api.fetch('/functions/compile', {
            method: 'POST',
            token: apiKey.secret,
            body: {
                code: 'export default {}'
            }
        });

        expect(res.res.status).toBe(403);
        expect(res.json).toStrictEqual({
            error: {
                code: 'forbidden',
                message: 'Insufficient scope. Required: environment:functions:compile'
            }
        });
    });

    it('rejects deploy-only scope on POST /functions/compile', async () => {
        const { apiKey } = await seedAccount(['environment:deploy']);

        const res = await api.fetch('/functions/compile', {
            method: 'POST',
            token: apiKey.secret,
            body: {
                code: 'export default {}'
            }
        });

        expect(res.res.status).toBe(403);
        expect(res.json).toStrictEqual({
            error: {
                code: 'forbidden',
                message: 'Insufficient scope. Required: environment:functions:compile'
            }
        });
    });

    it('accepts compile scope on POST /functions/compile', async () => {
        const { apiKey } = await seedAccount(['environment:functions:compile']);

        const res = await api.fetch('/functions/compile', {
            method: 'POST',
            token: apiKey.secret,
            body: {
                code: ''
            }
        });

        expect(res.res.status).toBe(400);
        isError(res.json);
        expect(res.json.error.code).toBe('invalid_body');
    });

    describe('without custom code access', () => {
        const code = 'export default {}';
        const gatedRoutes = [
            // Empty code stops at validation once the gate opens, so the test never reaches the compiler.
            { path: '/functions/compile', body: { code: '' } },
            { path: '/functions/dryruns', body: { integration_id: 'github', function_type: 'sync', code, connection_id: 'conn' } },
            { path: '/functions/deployments', body: { type: 'function', integration_id: 'github', function_name: 'syncIssues', function_type: 'sync', code } },
            { path: '/functions/deployments/bundle/preview', body: {} },
            { path: '/functions/deployments/bundle', body: {} },
            { path: '/sync/deploy/confirmation', body: {} },
            { path: '/sync/deploy', body: {} }
        ];

        it.each(gatedRoutes)('opens POST $path as soon as access is given', async ({ path, body }) => {
            const { account, apiKey } = await seeders.seedAccountEnvAndUser({ plan: { can_use_custom_code: false } });
            const send = () => api.fetch(path as '/functions/compile', { method: 'POST', token: apiKey.secret, body: body as { code: string } });

            const blocked = await send();
            isError(blocked.json);
            expect(blocked.json.error.code).toBe('custom_code_not_enabled');

            await updatePlanByTeam(db.knex, { account_id: account.id, can_use_custom_code: true });

            const allowed = await send();
            isError(allowed.json);
            expect(['invalid_body', 'integration_not_found']).toContain(allowed.json.error.code);
        });

        it.each(gatedRoutes)('reports a missing scope before missing access on POST $path', async ({ path, body }) => {
            const seed = await seeders.seedAccountEnvAndUser({ plan: { can_use_custom_code: false } });
            const { secret } = await createApiKeyWithScopes(seed, ['environment:mcp']);

            const res = await api.fetch(path as '/functions/compile', { method: 'POST', token: secret, body: body as { code: string } });

            expect(res.res.status).toBe(403);
            isError(res.json);
            expect(res.json.error.code).toBe('forbidden');
        });

        it('starts no job for a blocked dry run or deployment', async () => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser({ plan: { can_use_custom_code: false } });
            await seeders.createConfigSeed(env, 'github', 'github');

            for (const { path, body } of gatedRoutes) {
                await api.fetch(path as '/functions/compile', { method: 'POST', token: apiKey.secret, body: body as { code: string } });
            }

            expect(await db.knex(asyncJobsTableName).where({ environment_id: env.id })).toStrictEqual([]);
        });

        it('still lists functions and reads an earlier dry run', async () => {
            const { env, apiKey } = await seeders.seedAccountEnvAndUser({ plan: { can_use_custom_code: false } });
            const config = await seeders.createConfigSeed(env, 'github', 'github');
            await createExistingFunctionConfig({ environmentId: env.id, configId: config.id!, functionName: 'syncIssues' });
            const dryrun = await createDryrunSeed({ environmentId: env.id });

            const list = await api.fetch('/integrations/:uniqueKey/functions', {
                method: 'GET',
                token: apiKey.secret,
                params: { uniqueKey: 'github' },
                query: {}
            });
            expect(list.res.status).toBe(200);
            expect(JSON.stringify(list.json)).toContain('syncIssues');

            const read = await api.fetch('/functions/dryruns/:id', { method: 'GET', token: apiKey.secret, params: { id: dryrun.id } });
            expect(read.res.status).toBe(200);
        });

        it.each(gatedRoutes)('blocks POST $path and says how to get access', async ({ path, body }) => {
            const { apiKey } = await seeders.seedAccountEnvAndUser({ plan: { can_use_custom_code: false } });

            const res = await api.fetch(path as '/functions/compile', { method: 'POST', token: apiKey.secret, body: body as { code: string } });

            expect(res.res.status).toBe(403);
            expect(res.json).toStrictEqual({
                error: {
                    code: 'custom_code_not_enabled',
                    message:
                        'Custom functions are not enabled for this account. Upgrade to a paid plan or contact support@nango.dev to get access. Catalog templates still work.'
                }
            });
        });

        it('still deploys a catalog template', async () => {
            vi.spyOn(remoteFileService, 'copy').mockResolvedValue('_LOCAL_FILE_');
            const { env, apiKey } = await seeders.seedAccountEnvAndUser({ plan: { can_use_custom_code: false } });
            await seeders.createConfigSeed(env, 'airtable', 'airtable');

            const res = await api.fetch('/functions/deployments', {
                method: 'POST',
                token: apiKey.secret,
                body: { type: 'template', integration_id: 'airtable', template: 'sync-bases' }
            });

            expect(res.res.status).toBe(202);
        });
    });

    it('returns connection_not_found on POST /functions/dryruns', async () => {
        const { env, apiKey } = await seedAccount();
        await seeders.createConfigSeed(env, 'github', 'github');

        const res = await api.fetch('/functions/dryruns', {
            method: 'POST',
            token: apiKey.secret,
            body: {
                integration_id: 'github',
                function_type: 'sync',
                code: 'export default {}',
                connection_id: 'missing-connection'
            }
        });

        expect(res.res.status).toBe(404);
        expect(res.json).toStrictEqual({
            error: {
                code: 'connection_not_found',
                message: "Connection 'missing-connection' was not found for integration 'github'"
            }
        });
    });

    it('returns integration_not_found on POST /functions/dryruns', async () => {
        const { apiKey } = await seedAccount();

        const res = await api.fetch('/functions/dryruns', {
            method: 'POST',
            token: apiKey.secret,
            body: {
                integration_id: 'github',
                function_type: 'sync',
                code: 'export default {}',
                connection_id: 'missing-connection'
            }
        });

        expect(res.res.status).toBe(404);
        expect(res.json).toStrictEqual({
            error: {
                code: 'integration_not_found',
                message: "Integration 'github' was not found"
            }
        });
    });

    it('returns integration_not_found on POST /functions/deployments', async () => {
        const { apiKey } = await seedAccount();

        const res = await api.fetch('/functions/deployments', {
            method: 'POST',
            token: apiKey.secret,
            body: {
                type: 'function',
                integration_id: 'github',
                function_name: 'syncIssues',
                function_type: 'sync',
                code: 'export default {}'
            }
        });

        expect(res.res.status).toBe(404);
        expect(res.json).toStrictEqual({
            error: {
                code: 'integration_not_found',
                message: "Integration 'github' was not found"
            }
        });
    });

    it('deploys a template synchronously and returns a matching deployment response (type: template)', async () => {
        vi.spyOn(remoteFileService, 'copy').mockResolvedValue('_LOCAL_FILE_');
        const { env, apiKey } = await seedAccount(['environment:deploy']);
        await seeders.createConfigSeed(env, 'airtable', 'airtable');

        const res = await api.fetch('/functions/deployments', {
            method: 'POST',
            token: apiKey.secret,
            // function_type omitted: inferred from the template name
            body: { type: 'template', integration_id: 'airtable', template: 'sync-table-schemas' }
        });

        expect(res.res.status).toBe(202);
        isSuccess(res.json);
        // Same shape as the async `function` variant ({ id, status, created_at }), but a terminal status.
        expect(res.json.status).toBe('success');
        expect(res.json.id).toEqual(expect.any(String));
        expect(res.json.created_at).toEqual(expect.any(String));

        // The deployment is recorded as an async job, so it reads back like a code deploy.
        const getRes = await api.fetch('/functions/deployments/:id', {
            method: 'GET',
            token: apiKey.secret,
            params: { id: res.json.id }
        });

        expect(getRes.res.status).toBe(200);
        expect(getRes.json).toMatchObject({
            id: res.json.id,
            status: 'success',
            integration_id: 'airtable',
            function_name: 'sync-table-schemas',
            function_type: 'sync',
            deployed: true
        });
    });

    it('returns 409 ambiguous_function when a sync and an action share the template name', async () => {
        const { env, apiKey } = await seedAccount(['environment:deploy']);
        await seeders.createConfigSeed(env, 'anthropic', 'anthropic');
        // No published provider has a sync and an action sharing a name, so give anthropic an action named after its `models` sync.
        const anthropic = catalogStore.getEntry('anthropic');
        const action = anthropic?.actions[0];
        if (!anthropic || !action) {
            throw new Error('Expected anthropic catalog actions');
        }
        const withSharedName = { ...anthropic, actions: [...anthropic.actions, { ...action, name: 'models' }] };
        const getEntry = catalogStore.getEntry.bind(catalogStore);
        const spy = vi.spyOn(catalogStore, 'getEntry').mockImplementation((provider) => (provider === 'anthropic' ? withSharedName : getEntry(provider)));

        try {
            const res = await api.fetch('/functions/deployments', {
                method: 'POST',
                token: apiKey.secret,
                body: { type: 'template', integration_id: 'anthropic', template: 'models' }
            });

            isError(res.json);
            expect(res.res.status).toBe(409);
            expect(res.json.error.code).toBe('ambiguous_function');
        } finally {
            spy.mockRestore();
        }
    });

    it('returns 409 template_already_deployed when the template is already deployed', async () => {
        vi.spyOn(remoteFileService, 'copy').mockResolvedValue('_LOCAL_FILE_');
        const { env, apiKey } = await seedAccount(['environment:deploy']);
        await seeders.createConfigSeed(env, 'airtable', 'airtable');

        const body = { type: 'template', integration_id: 'airtable', template: 'sync-table-schemas' } as const;
        const first = await api.fetch('/functions/deployments', { method: 'POST', token: apiKey.secret, body });
        expect(first.res.status).toBe(202);

        const second = await api.fetch('/functions/deployments', { method: 'POST', token: apiKey.secret, body });
        isError(second.json);
        expect(second.res.status).toBe(409);
        expect(second.json.error.code).toBe('template_already_deployed');
    });

    it('returns 404 when the template does not exist for the integration', async () => {
        const { env, apiKey } = await seedAccount(['environment:deploy']);
        await seeders.createConfigSeed(env, 'airtable', 'airtable');

        const res = await api.fetch('/functions/deployments', {
            method: 'POST',
            token: apiKey.secret,
            body: { type: 'template', integration_id: 'airtable', template: 'does-not-exist' }
        });

        isError(res.json);
        expect(res.res.status).toBe(404);
        expect(res.json.error.code).toBe('template_not_found');
    });

    it('rejects allow_destructive on POST /functions/deployments for repo-managed functions', async () => {
        const { env, apiKey } = await seedAccount(['environment:deploy']);
        const providerConfig = await seeders.createConfigSeed(env, 'github', 'github');
        await createExistingFunctionConfig({
            environmentId: env.id,
            configId: providerConfig.id!,
            functionName: 'syncIssues',
            source: 'repo'
        });

        const res = await api.fetch('/functions/deployments', {
            method: 'POST',
            token: apiKey.secret,
            body: {
                type: 'function',
                integration_id: 'github',
                function_name: 'syncIssues',
                function_type: 'sync',
                code: 'export default {}',
                allow_destructive: true
            }
        });

        expect(res.res.status).toBe(400);
        expect(res.json).toStrictEqual({
            error: {
                code: 'invalid_request',
                message: "Cannot overwrite existing function 'syncIssues'"
            }
        });
    });

    it('returns stored dryrun status on GET /functions/dryruns/:id', async () => {
        const { env, apiKey } = await seedAccount(['environment:functions:dryrun']);
        const dryrun = await createDryrunSeed({
            environmentId: env.id,
            sandboxId: 'sandbox-id',
            startedAt: new Date('2099-01-01T00:00:00.000Z'),
            executionTimeoutAt: new Date('2099-01-01T00:10:00.000Z')
        });

        const res = await api.fetch('/functions/dryruns/:id', {
            method: 'GET',
            token: apiKey.secret,
            params: { id: dryrun.id }
        });

        expect(res.res.status).toBe(200);
        expect(res.json).toMatchObject({
            id: dryrun.id,
            status: 'running',
            integration_id: 'github',
            function_type: 'sync',
            started_at: '2099-01-01T00:00:00.000Z'
        });
        expect(res.json).not.toHaveProperty('status_url');
        expect(res.json).not.toHaveProperty('execution_timeout_at');
    });

    it('returns stored deployment status on GET /functions/deployments/:id', async () => {
        const { env, apiKey } = await seedAccount(['environment:deploy']);
        const deployment = await createDeploymentSeed({
            environmentId: env.id,
            sandboxId: 'sandbox-id',
            startedAt: new Date('2099-01-01T00:00:00.000Z'),
            executionTimeoutAt: new Date('2099-01-01T00:05:30.000Z')
        });

        const res = await api.fetch('/functions/deployments/:id', {
            method: 'GET',
            token: apiKey.secret,
            params: { id: deployment.id }
        });

        expect(res.res.status).toBe(200);
        expect(res.json).toMatchObject({
            id: deployment.id,
            status: 'running',
            integration_id: 'github',
            function_name: 'syncIssues',
            function_type: 'sync',
            started_at: '2099-01-01T00:00:00.000Z'
        });
        expect(res.json).not.toHaveProperty('status_url');
        expect(res.json).not.toHaveProperty('execution_timeout_at');
    });

    it('rejects POST /functions/dryruns/:id/result with a customer API key', async () => {
        const { env, apiKey } = await seedAccount(['environment:functions:dryrun']);
        const dryrun = await createDryrunSeed({ environmentId: env.id, startedAt: new Date() });

        const res = await fetch(`${api.url}/functions/dryruns/${dryrun.id}/result`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${apiKey.secret}`,
                'content-type': 'application/json'
            },
            body: JSON.stringify({ status: 'success', output: 'Executing -> function\nDone\n{"ok":true}' })
        });

        const json = (await res.json()) as unknown;
        expect(res.status).toBe(403);
        expect(json).toStrictEqual({
            error: {
                code: 'forbidden',
                message: 'This endpoint only accepts sandbox tokens'
            }
        });
    });

    it('rejects POST /functions/deployments/:id/result with a customer API key', async () => {
        const { env, apiKey } = await seedAccount(['environment:deploy']);
        const deployment = await createDeploymentSeed({ environmentId: env.id, startedAt: new Date() });

        const res = await fetch(`${api.url}/functions/deployments/${deployment.id}/result`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${apiKey.secret}`,
                'content-type': 'application/json'
            },
            body: JSON.stringify({ status: 'success', output: 'Successfully deployed the functions:\n- syncIssues@1' })
        });

        const json = (await res.json()) as unknown;
        expect(res.status).toBe(403);
        expect(json).toStrictEqual({
            error: {
                code: 'forbidden',
                message: 'This endpoint only accepts sandbox tokens'
            }
        });
    });

    it('accepts POST /functions/dryruns/:id/result with a sandbox token', async () => {
        const seed = await seedAccount(['environment:functions:dryrun']);
        const apiKey = await createApiKeyWithScopes(seed, ['environment:functions:dryrun']);
        const dryrun = await createDryrunSeed({ environmentId: seed.env.id, functionType: 'action', startedAt: new Date() });
        const sandboxToken = await sandboxApiKeyService.createSandboxApiKey(db.knex, {
            parentApiKeyId: apiKey.id,
            environmentId: seed.env.id,
            purpose: 'dryrun',
            dryrunId: dryrun.id,
            expiresAt: new Date(Date.now() + 60_000)
        });

        const res = await fetch(`${api.url}/functions/dryruns/${dryrun.id}/result`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${sandboxToken.unwrap()}`,
                'content-type': 'application/json'
            },
            body: JSON.stringify({ status: 'success', output: 'Building\nExecuting -> function\nDone\n{"ok":true}', duration_ms: 123 })
        });

        expect(res.status).toBe(200);
        expect(await res.json()).toStrictEqual({ ok: true });

        const getRes = await api.fetch('/functions/dryruns/:id', {
            method: 'GET',
            token: seed.apiKey.secret,
            params: { id: dryrun.id }
        });

        expect(getRes.res.status).toBe(200);
        expect(getRes.json).toMatchObject({
            id: dryrun.id,
            status: 'success',
            integration_id: 'github',
            function_type: 'action',
            duration_ms: 123,
            output: 'Executing -> function\nDone',
            result: { ok: true }
        });
        expect(getRes.json).not.toHaveProperty('status_url');
        expect(getRes.json).not.toHaveProperty('execution_timeout_at');
    });

    it('restricts deploy sandbox tokens to deployment APIs', async () => {
        const seed = await seedAccount(['environment:deploy']);
        const apiKey = await createApiKeyWithScopes(seed, ['environment:deploy']);
        const deployment = await createDeploymentSeed({ environmentId: seed.env.id, startedAt: new Date() });
        const sandboxToken = (
            await sandboxApiKeyService.createSandboxApiKey(db.knex, {
                parentApiKeyId: apiKey.id,
                environmentId: seed.env.id,
                purpose: 'deploy',
                deploymentId: deployment.id,
                expiresAt: new Date(Date.now() + 60_000)
            })
        ).unwrap();
        const headers = { authorization: `Bearer ${sandboxToken}` };

        const proxyRes = await fetch(`${api.url}/proxy/api.github.com/user`, { headers });
        expect(proxyRes.status).toBe(403);
        expect(await proxyRes.json()).toStrictEqual({
            error: { code: 'forbidden', message: 'Insufficient scope. Required: environment:proxy' }
        });

        const connectionRes = await fetch(`${api.url}/connection/connection-id`, { headers });
        expect(connectionRes.status).toBe(403);
        expect(await connectionRes.json()).toStrictEqual({
            error: {
                code: 'forbidden',
                message: 'Insufficient scope. Required one of: environment:connections:read or environment:connections:read_credentials'
            }
        });

        const integrationRes = await fetch(`${api.url}/integrations/integration-id`, { headers });
        expect(integrationRes.status).toBe(403);
        expect(await integrationRes.json()).toStrictEqual({
            error: {
                code: 'forbidden',
                message: 'Insufficient scope. Required one of: environment:integrations:read or environment:integrations:read_credentials'
            }
        });

        for (const endpoint of ['/sync/deploy/confirmation', '/sync/deploy']) {
            const deployRes = await fetch(`${api.url}${endpoint}`, {
                method: 'POST',
                headers: { ...headers, 'content-type': 'application/json' },
                body: '{}'
            });
            expect(deployRes.status).toBe(400);
            expect(await deployRes.json()).toMatchObject({ error: { code: 'invalid_body' } });
        }
    });

    it('accepts POST /functions/deployments/:id/result with a sandbox token', async () => {
        const seed = await seedAccount(['environment:deploy']);
        const apiKey = await createApiKeyWithScopes(seed, ['environment:deploy']);
        const deployment = await createDeploymentSeed({ environmentId: seed.env.id, functionType: 'sync', startedAt: new Date() });
        const sandboxToken = await sandboxApiKeyService.createSandboxApiKey(db.knex, {
            parentApiKeyId: apiKey.id,
            environmentId: seed.env.id,
            purpose: 'deploy',
            deploymentId: deployment.id,
            expiresAt: new Date(Date.now() + 60_000)
        });

        const res = await fetch(`${api.url}/functions/deployments/${deployment.id}/result`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${sandboxToken.unwrap()}`,
                'content-type': 'application/json'
            },
            body: JSON.stringify({
                status: 'success',
                output: 'Successfully deployed:\n- syncIssues@v1.0.0',
                duration_ms: 123
            })
        });

        expect(res.status).toBe(200);
        expect(await res.json()).toStrictEqual({ ok: true });

        const getRes = await api.fetch('/functions/deployments/:id', {
            method: 'GET',
            token: seed.apiKey.secret,
            params: { id: deployment.id }
        });

        expect(getRes.res.status).toBe(200);
        expect(getRes.json).toMatchObject({
            id: deployment.id,
            status: 'success',
            integration_id: 'github',
            function_name: 'syncIssues',
            function_type: 'sync',
            duration_ms: 123,
            deployed: true,
            deployed_functions: [{ name: 'syncIssues', version: '1.0.0' }],
            output: 'Successfully deployed:\n- syncIssues@v1.0.0'
        });
        expect(getRes.json).not.toHaveProperty('status_url');
        expect(getRes.json).not.toHaveProperty('execution_timeout_at');
    });

    it('accepts POST /functions/dryruns/:id/result with a sandbox token from a parent key without dryrun scope', async () => {
        const seed = await seedAccount(['environment:functions:dryrun']);
        const apiKey = await createApiKeyWithScopes(seed, ['environment:connections:read']);
        const dryrun = await createDryrunSeed({ environmentId: seed.env.id, startedAt: new Date() });
        const sandboxToken = await sandboxApiKeyService.createSandboxApiKey(db.knex, {
            parentApiKeyId: apiKey.id,
            environmentId: seed.env.id,
            purpose: 'dryrun',
            dryrunId: dryrun.id,
            expiresAt: new Date(Date.now() + 60_000)
        });

        const res = await fetch(`${api.url}/functions/dryruns/${dryrun.id}/result`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${sandboxToken.unwrap()}`,
                'content-type': 'application/json'
            },
            body: JSON.stringify({ status: 'failed', error: { message: 'Compilation failed' } })
        });

        expect(res.status).toBe(200);
        expect(await res.json()).toStrictEqual({ ok: true });
    });

    it('rejects POST /functions/deployments/:id/result with a sandbox token for another deployment', async () => {
        const seed = await seedAccount(['environment:deploy']);
        const apiKey = await createApiKeyWithScopes(seed, ['environment:deploy']);
        const deployment = await createDeploymentSeed({ environmentId: seed.env.id, startedAt: new Date() });
        const otherDeployment = await createDeploymentSeed({ environmentId: seed.env.id, startedAt: new Date() });
        const sandboxToken = await sandboxApiKeyService.createSandboxApiKey(db.knex, {
            parentApiKeyId: apiKey.id,
            environmentId: seed.env.id,
            purpose: 'deploy',
            deploymentId: otherDeployment.id,
            expiresAt: new Date(Date.now() + 60_000)
        });

        const res = await fetch(`${api.url}/functions/deployments/${deployment.id}/result`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${sandboxToken.unwrap()}`,
                'content-type': 'application/json'
            },
            body: JSON.stringify({ status: 'failed', error: { message: 'Deployment failed' } })
        });

        expect(res.status).toBe(403);
        expect(await res.json()).toStrictEqual({
            error: {
                code: 'forbidden',
                message: 'This sandbox token is not authorized for this deployment'
            }
        });
    });

    it('rejects POST /functions/dryruns/:id/result with a sandbox token for another dryrun', async () => {
        const seed = await seedAccount(['environment:functions:dryrun']);
        const apiKey = await createApiKeyWithScopes(seed, ['environment:functions:dryrun']);
        const dryrun = await createDryrunSeed({ environmentId: seed.env.id, startedAt: new Date() });
        const otherDryrun = await createDryrunSeed({ environmentId: seed.env.id, startedAt: new Date() });
        const sandboxToken = await sandboxApiKeyService.createSandboxApiKey(db.knex, {
            parentApiKeyId: apiKey.id,
            environmentId: seed.env.id,
            purpose: 'dryrun',
            dryrunId: otherDryrun.id,
            expiresAt: new Date(Date.now() + 60_000)
        });

        const res = await fetch(`${api.url}/functions/dryruns/${dryrun.id}/result`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${sandboxToken.unwrap()}`,
                'content-type': 'application/json'
            },
            body: JSON.stringify({ status: 'failed', error: { message: 'Compilation failed' } })
        });

        expect(res.status).toBe(403);
        expect(await res.json()).toStrictEqual({
            error: {
                code: 'forbidden',
                message: 'This sandbox token is not authorized for this dryrun'
            }
        });
    });
});
