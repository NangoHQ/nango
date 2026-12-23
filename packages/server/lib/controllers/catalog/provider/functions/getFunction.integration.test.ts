import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { seeders } from '@nangohq/shared';

import { isError, isSuccess, runServer, shouldBeProtected } from '../../../../utils/tests.js';

const route = '/catalog/:provider/functions/:name';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    it('requires an API key', async () => {
        const res = await api.fetch(route, { method: 'GET', params: { provider: 'github', name: 'create-issue' }, query: {} });

        shouldBeProtected(res);
    });

    it('returns a legacy action as a tool with its schemas, matching the list item', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const list = await api.fetch('/catalog/:provider/functions', {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: 'github' },
            query: { search: 'create-issue' }
        });
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'github', name: 'create-issue' }, query: {} });

        isSuccess(list.json);
        isSuccess(res.json);
        expect(res.res.status).toBe(200);
        expect(res.json.data).toStrictEqual({
            ...list.json.data.find(({ name }) => name === 'create-issue'),
            type: 'tool',
            input_json_schema: expect.objectContaining({ $ref: expect.any(String), definitions: expect.any(Object) }),
            output_json_schema: expect.objectContaining({ $ref: expect.any(String), definitions: expect.any(Object) })
        });
    });

    it('returns a sync with its models and schedule, matching the list item', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const list = await api.fetch('/catalog/:provider/functions', {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: 'github' },
            query: { type: 'sync', search: 'issues' }
        });
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: 'github', name: 'issues' },
            query: { type: 'sync' }
        });

        isSuccess(list.json);
        isSuccess(res.json);
        expect(res.json.data).toStrictEqual({
            ...list.json.data.find(({ name }) => name === 'issues'),
            input: null,
            returns: ['GithubIssue'],
            json_schema: { definitions: { GithubIssue: expect.objectContaining({ type: 'object' }) } },
            runs: 'every hour',
            auto_start: true
        });
    });

    it('returns a tool with its resolved input and output schemas', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const list = await api.fetch('/catalog/:provider/functions', {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: 'replicate' },
            query: { type: 'tool', search: 'get-model' }
        });
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params: { provider: 'replicate', name: 'get-model' }, query: {} });

        isSuccess(list.json);
        isSuccess(res.json);
        expect(res.json.data).toStrictEqual({
            ...list.json.data.find(({ name }) => name === 'get-model'),
            input_json_schema: expect.objectContaining({ $ref: '#/definitions/FunctionInput_replicate_getmodel', definitions: expect.any(Object) }),
            output_json_schema: expect.objectContaining({ $ref: '#/definitions/FunctionOutput_replicate_getmodel', definitions: expect.any(Object) })
        });
    });

    it.each([
        ['provider', { provider: 'not-a-provider', name: 'create-issue' }],
        ['function', { provider: 'github', name: 'not-a-function' }]
    ])('returns 404 for an unknown %s', async (_label, params) => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, { method: 'GET', token: apiKey.secret, params, query: {} });

        isError(res.json);
        expect(res.res.status).toBe(404);
        expect(res.json.error.code).toBe('not_found');
    });

    it('returns 404 when the type filter excludes the function', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: 'github', name: 'create-issue' },
            query: { type: 'sync' }
        });

        isError(res.json);
        expect(res.res.status).toBe(404);
    });

    it('rejects unknown query params', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            params: { provider: 'github', name: 'create-issue' },
            query: { foo: 'bar' } as never
        });

        isError(res.json);
        expect(res.res.status).toBe(400);
        expect(res.json.error.code).toBe('invalid_query_params');
    });
});
