import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import db from '@nangohq/database';
import { seeders } from '@nangohq/shared';
import { flags } from '@nangohq/utils';

import { envs } from '../env.js';
import { authenticateUser, getConnectSessionToken, isSuccess, runServer } from '../utils/tests.js';

let api: Awaited<ReturnType<typeof runServer>>;
const adminUuid = envs.NANGO_ADMIN_UUID;

const suspended = { error: { code: 'account_suspended', message: 'This account is suspended.', payload: {} } };

async function suspend(accountId: number) {
    await db.knex('_nango_accounts').where({ id: accountId }).update({ suspended_at: new Date(), suspended_reason: 'test' });
}

describe('account suspension', () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });
    afterEach(() => {
        flags.hasAdminCapabilities = false;
        envs.NANGO_ADMIN_UUID = adminUuid;
        envs.NANGO_IMPERSONATION_MFA_REQUIRED = true;
    });

    it('rejects a secret key until the account is resumed', async () => {
        const { account, apiKey } = await seeders.seedAccountEnvAndUser();

        await suspend(account.id);
        const whileSuspended = await api.fetch('/integrations', { method: 'GET', token: apiKey.secret });
        expect(whileSuspended.res.status).toBe(403);
        expect(whileSuspended.json).toStrictEqual(suspended);

        await db.knex('_nango_accounts').where({ id: account.id }).update({ suspended_at: null });
        const resumed = await api.fetch('/integrations', { method: 'GET', token: apiKey.secret });
        expect(resumed.res.status).toBe(200);
    });

    it('rejects a connect session token', async () => {
        const { account, apiKey } = await seeders.seedAccountEnvAndUser();
        const token = await getConnectSessionToken(api, apiKey.secret);

        await suspend(account.id);
        const res = await api.fetch('/integrations', { method: 'GET', token });
        expect(res.res.status).toBe(403);
        expect(res.json).toStrictEqual(suspended);
    });

    it('rejects a dashboard session', async () => {
        const { account, user } = await seeders.seedAccountEnvAndUser();
        const session = await authenticateUser(api, user);

        await suspend(account.id);
        // @ts-expect-error type declares `env` but the controller rejects any query param
        const res = await api.fetch('/api/v1/meta', { method: 'GET', session });
        expect(res.res.status).toBe(403);
        expect(res.json).toStrictEqual(suspended);
    });

    it('lets a Nango admin impersonate a suspended account', async () => {
        const admin = await seeders.seedAccountEnvAndUser();
        const target = await seeders.seedAccountEnvAndUser();
        flags.hasAdminCapabilities = true;
        envs.NANGO_ADMIN_UUID = admin.account.uuid;
        envs.NANGO_IMPERSONATION_MFA_REQUIRED = false;
        await suspend(target.account.id);

        const adminSession = await authenticateUser(api, admin.user);
        const impersonate = await api.fetch('/api/v1/admin/impersonate', {
            method: 'POST',
            query: { env: 'dev' },
            session: adminSession,
            body: { accountUUID: target.account.uuid, loginReason: 'incident' }
        });
        expect(impersonate.res.status).toBe(200);
        const session = impersonate.res.headers.getSetCookie()[0]?.split(';')[0] ?? adminSession;

        const res = await api.fetch('/api/v1/team', { method: 'GET', query: { env: 'dev' }, session });
        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.data.account.id).toBe(target.account.id);
        expect(res.json.data.account).not.toHaveProperty('suspended_at');
        expect(res.json.data.account).not.toHaveProperty('suspended_reason');
    });

    it('rejects an incoming webhook', async () => {
        const { account, env } = await seeders.seedAccountEnvAndUser();

        await suspend(account.id);
        const res = await fetch(`${api.url}/webhook/${env.uuid}/github`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
        expect(res.status).toBe(403);
        expect(await res.json()).toStrictEqual({ error: { code: 'account_suspended' } });
    });
});
