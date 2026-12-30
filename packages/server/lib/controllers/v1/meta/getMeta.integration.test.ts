import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { seeders } from '@nangohq/shared';

import { envs } from '../../../env.js';
import { authenticateUser, isSuccess, runServer, shouldBeProtected } from '../../../utils/tests.js';

const route = '/api/v1/meta';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });

    afterAll(() => {
        api.server.close();
    });

    it('should be protected', async () => {
        // @ts-expect-error type declares `env` but the controller rejects any query param
        const res = await api.fetch(route, { method: 'GET' });
        shouldBeProtected(res);
    });

    it('returns the audit-trail flag (off by default)', async () => {
        const { user } = await seeders.seedAccountEnvAndUser();
        const session = await authenticateUser(api, user);
        // @ts-expect-error type declares `env` but the controller rejects any query param
        const res = await api.fetch(route, { method: 'GET', session });
        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.data.auditTrail).toBe(false);
    });

    it('returns the account group properties the server sends to posthog', async () => {
        const { account, user, plan } = await seeders.seedAccountEnvAndUser();
        const session = await authenticateUser(api, user);
        // @ts-expect-error type declares `env` but the controller rejects any query param
        const res = await api.fetch(route, { method: 'GET', session });
        isSuccess(res.json);
        expect(res.json.data.accountGroup).toStrictEqual({ name: account.name, plan: plan.name, created_date: new Date(account.created_at).toISOString() });
    });

    it.each([false, true])('returns hasBaa %s from the account', async (hasBaa) => {
        const { account, user } = await seeders.seedAccountEnvAndUser();
        await db.knex('_nango_accounts').where({ id: account.id }).update({ has_baa: hasBaa });
        const session = await authenticateUser(api, user);
        // @ts-expect-error type declares `env` but the controller rejects any query param
        const res = await api.fetch(route, { method: 'GET', session });

        isSuccess(res.json);
        expect(res.json.data.hasBaa).toBe(hasBaa);
    });

    it.each([
        [true, 'enabled'],
        [false, 'disabled_by_instance']
    ])('returns whether the instance allows base URL overrides (%s)', async (allowed, expected) => {
        const previous = envs.NANGO_PROXY_BASE_URL_OVERRIDE_ENABLED;
        envs.NANGO_PROXY_BASE_URL_OVERRIDE_ENABLED = allowed;
        try {
            const { user } = await seeders.seedAccountEnvAndUser();
            const session = await authenticateUser(api, user);
            // @ts-expect-error type declares `env` but the controller rejects any query param
            const res = await api.fetch(route, { method: 'GET', session });
            isSuccess(res.json);
            expect(res.json.data.proxyBaseUrlOverride).toBe(expected);
        } finally {
            envs.NANGO_PROXY_BASE_URL_OVERRIDE_ENABLED = previous;
        }
    });

    it('returns gettingStartedDismissed false until the account dismisses it', async () => {
        const { user } = await seeders.seedAccountEnvAndUser();
        const session = await authenticateUser(api, user);
        // @ts-expect-error type declares `env` but the controller rejects any query param
        const res = await api.fetch(route, { method: 'GET', session });

        isSuccess(res.json);
        expect(res.json.data.gettingStartedDismissed).toBe(false);
    });

    it.each([
        { can_use_custom_code: true, expected: 'enabled' },
        { can_use_custom_code: false, expected: 'not_available' }
    ])('returns customCode $expected when can_use_custom_code is $can_use_custom_code', async ({ can_use_custom_code, expected }) => {
        const { user } = await seeders.seedAccountEnvAndUser({ plan: { can_use_custom_code } });
        const session = await authenticateUser(api, user);
        // @ts-expect-error type declares `env` but the controller rejects any query param
        const res = await api.fetch(route, { method: 'GET', session });

        isSuccess(res.json);
        expect(res.json.data.customCode).toBe(expected);
    });

    it('returns the tools-catalog flag for the account', async () => {
        const spy = vi.spyOn(getFlags(), 'hasCatalogTools').mockResolvedValue(true);
        const { account, user } = await seeders.seedAccountEnvAndUser();
        const session = await authenticateUser(api, user);
        // @ts-expect-error type declares `env` but the controller rejects any query param
        const res = await api.fetch(route, { method: 'GET', session });

        isSuccess(res.json);
        expect(res.json.data.toolsCatalog).toBe(true);
        expect(spy).toHaveBeenCalledWith(account.uuid);
        spy.mockRestore();
    });
});
