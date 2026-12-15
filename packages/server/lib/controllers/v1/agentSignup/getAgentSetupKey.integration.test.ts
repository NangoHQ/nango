import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { agentSignupService, seeders, userService } from '@nangohq/shared';
import { nanoid } from '@nangohq/utils';

import { authenticateUser, isSuccess, runServer, shouldBeProtected } from '../../../utils/tests.js';

import type * as emailHelpers from '../../../helpers/email.js';
import type { DBCustomerKey, DBUser } from '@nangohq/types';

vi.mock('../../../helpers/email.js', async (importActual) => ({
    ...(await importActual<typeof emailHelpers>()),
    sendVerificationEmail: vi.fn(() => Promise.resolve())
}));

const route = '/api/v1/environment/agent-setup-key';
const password = 'aZ1-foobar!!';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    async function claimedAgentSignup() {
        const created = (await agentSignupService.createAgentSignup(db.knex, { agentName: 'claude-code' })).unwrap();
        const email = `${nanoid()}@example.com`;
        const claim = await api.fetch('/api/v1/agent-signup/claim', {
            method: 'POST',
            body: { claim_token: created.claimToken, email, name: 'Ada', password }
        });
        expect(claim.res.status).toBe(200);
        const user = (await userService.getUserByEmail(email)) as DBUser;
        await userService.verifyUserEmail(user.id);
        return { ...created, session: await authenticateUser(api, user, password) };
    }

    function getAgentSetupKey(env: string, session: string) {
        // @ts-expect-error query params are required
        return api.fetch(route, { method: 'GET', query: { env }, session });
    }

    it('should be protected', async () => {
        // @ts-expect-error query params are required
        const res = await api.fetch(route, { method: 'GET', query: { env: 'dev' } });
        shouldBeProtected(res);
    });

    it('returns the key the agent created', async () => {
        const { apiKey, environment, session } = await claimedAgentSignup();

        const res = await getAgentSetupKey(environment.name, session);

        expect(res.res.status).toBe(200);
        isSuccess(res.json);
        expect(res.json.data).toStrictEqual({
            id: apiKey.id,
            uuid: apiKey.uuid,
            display_name: agentSignupService.AGENT_SETUP_KEY_NAME,
            agent_name: 'claude-code',
            expires_at: apiKey.expires_at?.toISOString()
        });
    });

    it('returns nothing in another environment', async () => {
        const { session } = await claimedAgentSignup();

        const res = await getAgentSetupKey('prod', session);

        isSuccess(res.json);
        expect(res.json.data).toBeNull();
    });

    it('returns nothing once the key is deleted', async () => {
        const { apiKey, environment, session } = await claimedAgentSignup();
        await db.knex<DBCustomerKey>('customer_keys').where({ id: apiKey.id }).update({ deleted_at: new Date() });

        const res = await getAgentSetupKey(environment.name, session);

        isSuccess(res.json);
        expect(res.json.data).toBeNull();
    });

    it('returns nothing once the key has expired', async () => {
        const { apiKey, environment, session } = await claimedAgentSignup();
        await db
            .knex<DBCustomerKey>('customer_keys')
            .where({ id: apiKey.id })
            .update({ expires_at: new Date(Date.now() - 1000) });

        const res = await getAgentSetupKey(environment.name, session);

        isSuccess(res.json);
        expect(res.json.data).toBeNull();
    });

    it('returns nothing for an account an agent did not create', async () => {
        const { env, user } = await seeders.seedAccountEnvAndUser();
        const session = await authenticateUser(api, user);

        const res = await getAgentSetupKey(env.name, session);

        isSuccess(res.json);
        expect(res.json.data).toBeNull();
    });
});
