import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';

import { createClient } from '@clickhouse/client';
import tracer from 'dd-trace';
import knexFactory from 'knex';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createInstallationServer } from '../../../../installation/server.js';
import { mintInstallationToken } from '../../../../installation/token.js';
import { logger } from '../../../../utils.js';
import { installationsClickhouseClient } from '../../../clickhouse/clickhouse.js';
import { migrate as migrateClickhouse } from '../../../clickhouse/migrate.js';
import { migrate } from '../../../db/migrate.js';
import { seedInstallation } from '../../../seeders/installation.seeder.js';
import { createCloudServer } from '../../../server.js';
import { requireInstallation } from '../../../services/installation.service.js';
import { TELEMETRY_UPLOAD_MAX_BODY_BYTES } from '../../../uploads/constants.js';
import { route } from './postUploads.js';

import type { RegistryDb } from '../../../services/db.js';
import type { ClickHouseClient } from '@clickhouse/client';
import type { Express } from 'express';
import type { Knex } from 'knex';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const schema = 'self_hosting_upload_test';
const database = 'installations_upload_test';

let knex: Knex;
let db: RegistryDb;
let admin: ClickHouseClient;
let clickhouse: ClickHouseClient;
let api: Server;
let url: string;

const installation = (name: string, options?: { licensed?: boolean }) => seedInstallation(db, name, options);

const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

const today = new Date().toISOString().slice(0, 10);
const metric = 'nango.hosted_metric.active_concurrency.max';

const row = (overrides: Record<string, unknown> = {}) => ({
    kind: 'row',
    ts: `${yesterday}T00:00:00.000Z`,
    metric,
    attributes: {},
    value: 1,
    ...overrides
});

const upload = (installationId: string, rows: Record<string, unknown>[], header: Record<string, unknown> = {}) =>
    gzipSync(
        Buffer.from(
            [{ kind: 'header', installation_id: installationId, metric, from: `${yesterday}T00:00:00.000Z`, to: `${today}T00:00:00.000Z`, ...header }, ...rows]
                .map((line) => JSON.stringify(line))
                .join('\n')
        )
    );

async function post(
    body: Buffer,
    { token, headers = {}, to = url }: { token?: string | undefined; headers?: Record<string, string>; to?: string } = {}
): Promise<{ status: number; json: unknown }> {
    const res = await fetch(`${to}${route.path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/gzip', ...(token && { authorization: `Bearer ${token}` }), ...headers },
        body
    });
    return { status: res.status, json: await res.json() };
}

const send = async (privateKeyPem: string, body: Buffer) => post(body, { token: await mintInstallationToken(privateKeyPem, { body }) });

async function storedIn(db: string, installationId: string): Promise<{ ts: string; metric: string; attributes: string; value: number }[]> {
    const res = await admin.query({
        query: `SELECT ts, metric, attributes, value FROM {db:Identifier}.metrics FINAL WHERE installation_id = {id:UUID} ORDER BY metric, ts, attributes`,
        format: 'JSONEachRow',
        query_params: { db, id: installationId }
    });
    return res.json();
}

const stored = (installationId: string) => storedIn(database, installationId);

const listen = async (server: Express): Promise<Server> => {
    const listening = server.listen(0);
    await new Promise((resolve) => listening.once('listening', resolve));
    return listening;
};
const address = (server: Server) => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const setUser = vi.spyOn(tracer, 'setUser');
const span = { setTag: vi.fn(), addTags: vi.fn() };
vi.spyOn(tracer, 'scope').mockReturnValue({ active: () => span } as unknown as ReturnType<typeof tracer.scope>);

beforeAll(async () => {
    const postgres = `postgres://${process.env['NANGO_DB_USER']}:${process.env['NANGO_DB_PASSWORD']}@${process.env['NANGO_DB_HOST']}:${process.env['NANGO_DB_PORT']}`;
    knex = knexFactory({ client: 'pg', connection: { connectionString: postgres } });
    db = { knex, schema };
    await knex.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
    (await migrate({ knex, schema })).unwrap();

    const clickhouseUrl = process.env['CLICKHOUSE_URL']!;
    admin = createClient({ url: clickhouseUrl });
    await admin.command({ query: `DROP DATABASE IF EXISTS ${database}` });
    (await migrateClickhouse({ clickhouseUrl, database })).unwrap();
    clickhouse = installationsClickhouseClient(clickhouseUrl, { database });

    api = await listen(createCloudServer({ db, clickhouse }));
    url = address(api);
});

afterAll(async () => {
    await new Promise((resolve) => api.close(resolve));
    await clickhouse.close();
    await admin.command({ query: `DROP DATABASE IF EXISTS ${database}` });
    await admin.close();
    await knex.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
    await knex.destroy();
});

beforeEach(() => {
    setUser.mockClear();
    span.setTag.mockClear();
    span.addTags.mockClear();
});

describe('POST /v1/telemetry/uploads', () => {
    it('stores the rows under the installation of the token', async () => {
        const { uuid, privateKeyPem } = await installation('accepted');

        const res = await send(
            privateKeyPem,
            upload(uuid, [row({ value: 3, attributes: { producer_id: 'a1', environment: 'prod' } }), row({ ts: `${yesterday}T00:01:00.000Z`, value: 5 })])
        );

        expect(res).toEqual({ status: 200, json: { rows: 2 } });
        expect(setUser).toHaveBeenCalledExactlyOnceWith({ id: uuid, name: 'accepted' });
        expect(await stored(uuid)).toEqual([
            {
                ts: `${yesterday} 00:00:00.000`,
                metric: 'nango.hosted_metric.active_concurrency.max',
                attributes: '{"environment":"prod","producer_id":"a1"}',
                value: 3
            },
            { ts: `${yesterday} 00:01:00.000`, metric: 'nango.hosted_metric.active_concurrency.max', attributes: '{}', value: 5 }
        ]);
        expect(span.addTags).toHaveBeenCalledExactlyOnceWith({ 'nango.installationId': uuid, 'nango.upload.rows': 2 });
        expect(span.setTag).not.toHaveBeenCalledWith('error', expect.anything());
    });

    it('keeps the last managed version the installation sent', async () => {
        const { uuid, privateKeyPem } = await installation('managed-version');
        const recorded = async () => (await requireInstallation(db, { uuid })).unwrap().managed_version;

        expect(await recorded()).toBeNull();

        expect((await send(privateKeyPem, upload(uuid, [row()], { managed_version: '1.7.4' }))).status).toBe(200);
        expect(await recorded()).toBe('1.7.4');

        expect((await send(privateKeyPem, upload(uuid, [row()]))).status).toBe(200);
        expect((await send(privateKeyPem, upload(uuid, [row()], { managed_version: null }))).status).toBe(200);
        expect(await recorded()).toBe('1.7.4');

        expect((await send(privateKeyPem, upload(uuid, [row()], { managed_version: '1.8.0' }))).status).toBe(200);
        expect(await recorded()).toBe('1.8.0');
    });

    it('a replayed upload leaves one copy of each row', async () => {
        const { uuid, privateKeyPem } = await installation('replayed');
        const body = upload(uuid, [row(), row({ ts: `${yesterday}T00:01:00.000Z` })]);

        expect((await send(privateKeyPem, body)).status).toBe(200);
        expect((await send(privateKeyPem, body)).status).toBe(200);

        expect(await stored(uuid)).toHaveLength(2);
    });

    it('accepts a header that names the installation in upper case', async () => {
        const { uuid, privateKeyPem } = await installation('upper-case');

        const res = await send(privateKeyPem, upload(uuid.toUpperCase(), [row()]));

        expect(res).toEqual({ status: 200, json: { rows: 1 } });
        expect(await stored(uuid)).toHaveLength(1);
    });

    it('rejects an upload whose header names another installation', async () => {
        const sender = await installation('sender');
        const other = await installation('other');

        const res = await send(sender.privateKeyPem, upload(other.uuid, [row()]));

        expect(res).toEqual({
            status: 403,
            json: { error: { code: 'installation_mismatch', message: 'the header names another installation than the token' } }
        });
        expect(await stored(sender.uuid)).toEqual([]);
        expect(await stored(other.uuid)).toEqual([]);
    });

    it('rejects a request without a token', async () => {
        const { uuid } = await installation('no-token');

        const res = await post(upload(uuid, [row()]));

        expect(res).toMatchObject({ status: 401, json: { error: { code: 'missing_token' } } });
        expect(setUser).not.toHaveBeenCalled();
        expect(await stored(uuid)).toEqual([]);
    });

    it('rejects a token minted for another body', async () => {
        const { uuid, kid, privateKeyPem } = await installation('other-body');
        const token = await mintInstallationToken(privateKeyPem, { body: upload(uuid, [row({ value: 1 })]) });
        const warning = vi.spyOn(logger, 'warning');

        const res = await post(upload(uuid, [row({ value: 1000 })]), { token });

        expect(res).toMatchObject({ status: 401, json: { error: { code: 'body_mismatch' } } });
        expect(warning).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('body_mismatch'), { kid }, undefined);
        warning.mockRestore();
        expect(await stored(uuid)).toEqual([]);
    });

    it.each([
        ['is not valid', () => Promise.resolve('not.a.token'), 401, 'malformed'],
        [
            'is from an installation without a license',
            (privateKeyPem: string) => mintInstallationToken(privateKeyPem, { body: Buffer.alloc(0) }),
            403,
            'no_license'
        ]
    ])('answers without reading the body when the token %s', async (name, token, status, code) => {
        const { privateKeyPem } = await installation(`unread ${name}`, { licensed: false });

        const res = await post(Buffer.alloc(TELEMETRY_UPLOAD_MAX_BODY_BYTES + 1), { token: await token(privateKeyPem) });

        expect(res).toMatchObject({ status, json: { error: { code } } });
    });

    it('rejects an installation without a license', async () => {
        const { uuid, privateKeyPem } = await installation('unlicensed', { licensed: false });

        const res = await send(privateKeyPem, upload(uuid, [row()]));

        expect(res).toMatchObject({ status: 403, json: { error: { code: 'no_license' } } });
        expect(await stored(uuid)).toEqual([]);
    });

    it('rejects the whole upload when one row is invalid', async () => {
        const { uuid, privateKeyPem } = await installation('invalid-row');

        const res = await send(privateKeyPem, upload(uuid, [row(), row({ value: 'many' })]));

        expect(res).toEqual({ status: 400, json: { error: { code: 'invalid_row', message: 'line 3 is not a valid row' } } });
        expect(span.addTags).toHaveBeenCalledWith({ 'nango.errorCode': 'invalid_row', 'nango.errorMessage': 'line 3 is not a valid row' });
        expect(span.setTag).not.toHaveBeenCalledWith('error', expect.anything());
        expect(await stored(uuid)).toEqual([]);
    });

    it('rejects a body over the size limit, and logs the key the request claims to be from', async () => {
        const { kid, privateKeyPem } = await installation('oversized');
        const warning = vi.spyOn(logger, 'warning');
        try {
            const res = await post(Buffer.alloc(TELEMETRY_UPLOAD_MAX_BODY_BYTES + 1), {
                token: await mintInstallationToken(privateKeyPem, { body: Buffer.alloc(0) })
            });

            expect(res).toMatchObject({ status: 413, json: { error: { code: 'request_too_large' } } });
            expect(warning).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('request_too_large'), { kid }, undefined);
        } finally {
            warning.mockRestore();
        }
    });

    it('rejects a body sent with a content encoding', async () => {
        const { uuid, privateKeyPem } = await installation('encoded');
        const body = upload(uuid, [row()]);

        const res = await post(body, { token: await mintInstallationToken(privateKeyPem, { body }), headers: { 'content-encoding': 'gzip' } });

        expect(res).toMatchObject({ status: 400, json: { error: { code: 'invalid_encoding' } } });
        expect(await stored(uuid)).toEqual([]);
    });

    it('answers 500 when the registry cannot be read', async () => {
        const { uuid, privateKeyPem } = await installation('registry-down');
        const unreadable = await listen(createCloudServer({ db: { knex, schema: 'self_hosting_upload_test_nowhere' }, clickhouse }));
        try {
            const body = upload(uuid, [row()]);

            const res = await post(body, { token: await mintInstallationToken(privateKeyPem, { body }), to: address(unreadable) });

            expect(res).toEqual({ status: 500, json: { error: { code: 'registry_unavailable', message: 'the registry is unavailable' } } });
            expect(await stored(uuid)).toEqual([]);
        } finally {
            await new Promise((resolve) => unreadable.close(resolve));
        }
    });

    it('answers 500 when the rows cannot be stored', async () => {
        const { uuid, privateKeyPem } = await installation('insert-failed');
        const nowhere = installationsClickhouseClient(process.env['CLICKHOUSE_URL']!, { database: 'installations_upload_test_nowhere' });
        const broken = await listen(createCloudServer({ db, clickhouse: nowhere }));
        try {
            const body = upload(uuid, [row()]);

            const res = await post(body, { token: await mintInstallationToken(privateKeyPem, { body }), to: address(broken) });

            expect(res).toEqual({ status: 500, json: { error: { code: 'insert_failed', message: 'the upload could not be stored' } } });
            expect(span.setTag).toHaveBeenCalledWith('error', expect.any(Error));
        } finally {
            await new Promise((resolve) => broken.close(resolve));
            await nowhere.close();
        }
    });

    describe('with a mirror', () => {
        const mirrorDatabase = 'installations_upload_mirror_test';
        const on = () => Promise.resolve(true);
        let mirror: ClickHouseClient;
        let mirrored: Server;

        beforeAll(async () => {
            const clickhouseUrl = process.env['CLICKHOUSE_URL']!;
            await admin.command({ query: `DROP DATABASE IF EXISTS ${mirrorDatabase}` });
            (await migrateClickhouse({ clickhouseUrl, database: mirrorDatabase })).unwrap();
            mirror = installationsClickhouseClient(clickhouseUrl, { database: mirrorDatabase });
            mirrored = await listen(createCloudServer({ db, clickhouse, mirror: { client: mirror, enabled: on } }));
        });

        afterAll(async () => {
            await new Promise((resolve) => mirrored.close(resolve));
            await mirror.close();
            await admin.command({ query: `DROP DATABASE IF EXISTS ${mirrorDatabase}` });
        });

        it('stores the rows on both sides', async () => {
            const { uuid, privateKeyPem } = await installation('mirrored');
            const body = upload(uuid, [row({ value: 3 }), row({ ts: `${yesterday}T00:01:00.000Z`, value: 5 })]);

            const res = await post(body, { token: await mintInstallationToken(privateKeyPem, { body }), to: address(mirrored) });

            expect(res).toEqual({ status: 200, json: { rows: 2 } });
            expect((await stored(uuid)).map((r) => r.value)).toEqual([3, 5]);
            await vi.waitFor(async () => expect((await storedIn(mirrorDatabase, uuid)).map((r) => r.value)).toEqual([3, 5]));
        });

        it('stores the rows on the primary alone while the switch is off', async () => {
            const { uuid, privateKeyPem } = await installation('mirror-off');
            const off = await listen(createCloudServer({ db, clickhouse, mirror: { client: mirror, enabled: () => Promise.resolve(false) } }));
            const insert = vi.spyOn(mirror, 'insert');
            try {
                const body = upload(uuid, [row()]);

                const res = await post(body, { token: await mintInstallationToken(privateKeyPem, { body }), to: address(off) });
                await new Promise(setImmediate);

                expect(res).toEqual({ status: 200, json: { rows: 1 } });
                expect(await stored(uuid)).toHaveLength(1);
                expect(insert).not.toHaveBeenCalled();
                expect(await storedIn(mirrorDatabase, uuid)).toEqual([]);
            } finally {
                insert.mockRestore();
                await new Promise((resolve) => off.close(resolve));
            }
        });

        it('answers 200 when only the mirror cannot store', async () => {
            const { uuid, privateKeyPem } = await installation('mirror-down');
            const nowhere = installationsClickhouseClient(process.env['CLICKHOUSE_URL']!, { database: 'installations_upload_mirror_test_nowhere' });
            const broken = await listen(createCloudServer({ db, clickhouse, mirror: { client: nowhere, enabled: on } }));
            const insert = vi.spyOn(nowhere, 'insert');
            try {
                const body = upload(uuid, [row()]);

                const res = await post(body, { token: await mintInstallationToken(privateKeyPem, { body }), to: address(broken) });

                expect(res).toEqual({ status: 200, json: { rows: 1 } });
                expect(await stored(uuid)).toHaveLength(1);
                await vi.waitFor(() => expect(insert).toHaveBeenCalledOnce());
                await expect(insert.mock.results[0]!.value).rejects.toThrow();
                expect(await storedIn(mirrorDatabase, uuid)).toEqual([]);
            } finally {
                await new Promise((resolve) => broken.close(resolve));
                await nowhere.close();
            }
        });
    });

    it('is not served on the installation side', async () => {
        const installationSide = await listen(createInstallationServer({ manualTelemetryExport: null }));
        try {
            const res = await post(upload(randomUUID(), [row()]), { token: 'any', to: address(installationSide) });

            expect(res).toEqual({ status: 404, json: { error: { code: 'not_found' } } });
        } finally {
            await new Promise((resolve) => installationSide.close(resolve));
        }
    });

    it('only answers a POST', async () => {
        const res = await fetch(`${url}${route.path}`);

        expect({ status: res.status, json: await res.json() }).toEqual({ status: 404, json: { error: { code: 'not_found' } } });
    });
});
