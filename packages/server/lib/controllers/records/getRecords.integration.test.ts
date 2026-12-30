import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { format, records } from '@nangohq/records';
import { agentSessionResultModel, seeders } from '@nangohq/shared';
import { Capping } from '@nangohq/usage';

import { isError, isSuccess, runServer, shouldBeProtected } from '../../utils/tests.js';
import { capping, usageTracker } from '../../utils/usage.js';
import { getLookbackCutoff } from './getRecords.js';

const route = '/records';
let api: Awaited<ReturnType<typeof runServer>>;
describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
        await records.migrate();
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });
    afterAll(() => {
        api.server.close();
    });

    it('should be protected', async () => {
        const res = await api.fetch(route, {
            method: 'GET',
            query: { model: 'Ticket' },
            headers: { 'connection-id': 't', 'provider-config-key': '' }
        });

        shouldBeProtected(res);
    });

    it('should require model', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        // @ts-expect-error on purpose
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret
        });
        isError(res.json);
        expect(res.res.status).toBe(400);
        expect(res.json).toStrictEqual({
            error: {
                code: 'invalid_query_params',
                errors: [{ code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['model'] }]
            }
        });
    });

    it('should reject an agent session result model', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            headers: { 'connection-id': 'a', 'provider-config-key': 'github' },
            query: { model: agentSessionResultModel('0b5ff4f1-8d3b-4e0a-9d4c-3f0d6c1b2a10') }
        });
        isError(res.json);
        expect(res.res.status).toBe(400);
        expect(res.json.error.code).toBe('invalid_query_params');
    });

    it('should require headers', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        // @ts-expect-error on purpose
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket' }
        });
        isError(res.json);
        expect(res.res.status).toBe(400);
        expect(res.json).toStrictEqual({
            error: {
                code: 'invalid_headers',
                errors: [
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['connection-id'] },
                    { code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['provider-config-key'] }
                ]
            }
        });
    });

    it('should complain about unknown connection', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket' },
            headers: { 'connection-id': 't', 'provider-config-key': 'a' }
        });
        isError(res.json);
        expect(res.json).toStrictEqual({
            error: { code: 'unknown_connection', message: 'Provided ConnectionId and ProviderConfigKey does not match a valid connection' }
        });
        expect(res.res.status).toBe(400);
    });

    it('should get empty records', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const conn = await seeders.createConnectionSeed({ env, provider: 'github' });
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket' },
            headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
        });
        isSuccess(res.json);
        expect(res.json).toStrictEqual({
            next_cursor: null,
            records: []
        });
        expect(res.res.status).toBe(200);
    });

    it('should refuse to return records once the sync data transfer cap is reached', async () => {
        // Capping is off in tests, so route the server's instance to an enabled one on the same usage tracker
        const enabledCapping = new Capping(usageTracker, { enabled: true });
        vi.spyOn(capping, 'getStatus').mockImplementation((...args) => enabledCapping.getStatus(...args));

        const { account, env, apiKey } = await seeders.seedAccountEnvAndUser({ plan: { sync_data_transfer_max: 100 } });
        const conn = await seeders.createConnectionSeed({ env, provider: 'github' });
        const getRecords = () =>
            api.fetch(route, {
                method: 'GET',
                token: apiKey.secret,
                query: { model: 'Ticket' },
                headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
            });

        await usageTracker.incr({ accountId: account.id, metric: 'sync_data_transfer', delta: 99 });
        expect((await getRecords()).res.status).toBe(200);

        await usageTracker.incr({ accountId: account.id, metric: 'sync_data_transfer', delta: 1 });
        const res = await getRecords();

        expect(res.res.status).toBe(402);
        isError(res.json);
        expect(res.json).toStrictEqual({
            error: {
                code: 'plan_limit',
                message: 'You have reached the sync data transfer limits for your plan. Please upgrade your plan to remove the limits.'
            }
        });
    });

    it('should get multiple page of records', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const conn = await seeders.createConnectionSeed({ env, provider: 'github' });

        await records.upsert({
            records: format
                .formatRecords({
                    data: [
                        { id: 'record1', foo: 'bar' },
                        { id: 'record2', foo: 'bar' },
                        { id: 'record3', foo: 'bar' }
                    ],
                    syncId: '695a23e3-64aa-4978-87bf-2cfc9044e675',
                    syncJobId: 1,
                    connectionId: conn.id,
                    model: 'Ticket'
                })
                .unwrap(),
            connectionId: conn.id,
            environmentId: env.id,
            model: 'Ticket',
            plan: null
        });

        // Fetch first page
        const resPage1 = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', limit: 2 },
            headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
        });
        isSuccess(resPage1.json);
        expect(resPage1.json).toStrictEqual<typeof resPage1.json>({
            next_cursor: expect.any(String),
            records: [
                {
                    id: expect.any(String),
                    foo: 'bar',
                    _nango_metadata: {
                        cursor: expect.any(String),
                        deleted_at: null,
                        pruned_at: null,
                        first_seen_at: expect.toBeIsoDateTimezone(),
                        last_action: 'ADDED',
                        last_modified_at: expect.toBeIsoDateTimezone()
                    }
                },
                {
                    id: expect.any(String),
                    foo: 'bar',
                    _nango_metadata: {
                        cursor: expect.any(String),
                        deleted_at: null,
                        pruned_at: null,
                        first_seen_at: expect.toBeIsoDateTimezone(),
                        last_action: 'ADDED',
                        last_modified_at: expect.toBeIsoDateTimezone()
                    }
                }
            ]
        });
        expect(resPage1.res.status).toBe(200);

        // Fetch second page
        const resPage2 = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', limit: 2, cursor: resPage1.json.next_cursor! },
            headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
        });
        isSuccess(resPage2.json);
        expect(resPage2.json).toStrictEqual<typeof resPage2.json>({
            next_cursor: null,
            records: [
                {
                    id: expect.any(String),
                    foo: 'bar',
                    _nango_metadata: {
                        cursor: expect.any(String),
                        deleted_at: null,
                        pruned_at: null,
                        first_seen_at: expect.toBeIsoDateTimezone(),
                        last_action: 'ADDED',
                        last_modified_at: expect.toBeIsoDateTimezone()
                    }
                }
            ]
        });
    });

    it('should filter', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const conn = await seeders.createConnectionSeed({ env, provider: 'github' });

        await records.upsert({
            records: format
                .formatRecords({
                    data: [
                        { id: 'record1', foo: 'bar' },
                        { id: 'record2', foo: 'bar' },
                        { id: 'record3', foo: 'bar' }
                    ],
                    syncId: '695a23e3-64aa-4978-87bf-2cfc9044e675',
                    syncJobId: 1,
                    connectionId: conn.id,
                    model: 'Ticket'
                })
                .unwrap(),
            connectionId: conn.id,
            environmentId: env.id,
            model: 'Ticket',
            plan: null
        });

        // Added
        const resAdded = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', filter: 'added' },
            headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
        });
        isSuccess(resAdded.json);
        expect(resAdded.json.records).toHaveLength(3);

        await records.upsert({
            records: format
                .formatRecords({
                    data: [{ id: 'record1', foo: 'bar2' }],
                    syncId: '695a23e3-64aa-4978-87bf-2cfc9044e675',
                    syncJobId: 2,
                    connectionId: conn.id,
                    model: 'Ticket'
                })
                .unwrap(),
            connectionId: conn.id,
            environmentId: env.id,
            model: 'Ticket',
            plan: null
        });

        // Updated
        const resUpdated = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', filter: 'UPDATED' },
            headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
        });
        isSuccess(resUpdated.json);
        expect(resUpdated.json.records).toHaveLength(1);

        // Deleted
        const resDeleted = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', filter: 'deleted' },
            headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
        });
        isSuccess(resDeleted.json);
        expect(resDeleted.json.records).toHaveLength(0);

        // Multiple filters
        const resMultiple = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', filter: 'added,UPDATED' },
            headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
        });

        isSuccess(resMultiple.json);
        expect(resMultiple.json.records).toHaveLength(3);
    });

    it('should reject delta older than 12 months', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const tooOld = new Date(getLookbackCutoff().getTime() - 1).toISOString();
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', delta: tooOld },
            headers: { 'connection-id': 't', 'provider-config-key': 'a' }
        });
        isError(res.json);
        expect(res.res.status).toBe(400);
        expect(res.json).toStrictEqual({
            error: {
                code: 'invalid_query_params',
                errors: [{ code: 'custom', message: 'must be within the last 12 months', path: ['delta'] }]
            }
        });
    });

    it('should reject modified_after older than 12 months', async () => {
        const { apiKey } = await seeders.seedAccountEnvAndUser();
        const tooOld = new Date(getLookbackCutoff().getTime() - 1).toISOString();
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', modified_after: tooOld },
            headers: { 'connection-id': 't', 'provider-config-key': 'a' }
        });
        isError(res.json);
        expect(res.res.status).toBe(400);
        expect(res.json).toStrictEqual({
            error: {
                code: 'invalid_query_params',
                errors: [{ code: 'custom', message: 'must be within the last 12 months', path: ['modified_after'] }]
            }
        });
    });

    it('should accept delta within 12 months', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const conn = await seeders.createConnectionSeed({ env, provider: 'github' });
        const oneHourAgo = new Date(Date.now() - 3_600_000).toISOString();
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', delta: oneHourAgo },
            headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
        });
        isSuccess(res.json);
        expect(res.res.status).toBe(200);
    });

    it('should query by id', async () => {
        const { env, apiKey } = await seeders.seedAccountEnvAndUser();
        const conn = await seeders.createConnectionSeed({ env, provider: 'github' });

        await records.upsert({
            records: format
                .formatRecords({
                    data: [
                        { id: 'record1', foo: 'bar' },
                        { id: 'record2', foo: 'bar' },
                        { id: 'record3', foo: 'bar' }
                    ],
                    syncId: '695a23e3-64aa-4978-87bf-2cfc9044e675',
                    syncJobId: 1,
                    connectionId: conn.id,
                    model: 'Ticket'
                })
                .unwrap(),
            connectionId: conn.id,
            environmentId: env.id,
            model: 'Ticket',
            plan: null
        });

        // One ID
        const res = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', ids: ['record2'] },
            headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
        });
        isSuccess(res.json);
        expect(res.json.records).toHaveLength(1);
        expect(res.json.records[0]?.id).toEqual('record2');

        // Multiple ID
        const resMulti = await api.fetch(route, {
            method: 'GET',
            token: apiKey.secret,
            query: { model: 'Ticket', ids: ['record2', 'record3'] },
            headers: { 'connection-id': conn.connection_id, 'provider-config-key': 'github' }
        });
        isSuccess(resMulti.json);
        expect(resMulti.json.records).toHaveLength(2);
    });
});
