import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import db from '@nangohq/database';
import { agentSignupService, seeders } from '@nangohq/shared';

import { isSuccess, runServer } from '../../../utils/tests.js';

import type { DBAgentSignup } from '@nangohq/types';

const route = '/api/v1/agent-signup/claim-info';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`POST ${route}`, () => {
    beforeAll(async () => {
        api = await runServer();
    });
    afterAll(() => {
        api.server.close();
    });

    async function agentSignup() {
        return (await agentSignupService.createAgentSignup(db.knex, { agentName: 'claude-code' })).unwrap();
    }

    it('describes an unclaimed signup', async () => {
        const { account, signup, claimToken } = await agentSignup();

        const res = await api.fetch(route, { method: 'POST', body: { claim_token: claimToken } });

        expect(res.res.status).toBe(200);
        expect(res.json).toStrictEqual<typeof res.json>({
            data: {
                state: 'unclaimed',
                account: { uuid: account.uuid },
                created_at: signup.created_at.toISOString(),
                expires_at: signup.expires_at.toISOString()
            }
        });
    });

    it('describes an expired signup', async () => {
        const { signup, claimToken } = await agentSignup();
        await db
            .knex<DBAgentSignup>('agent_signups')
            .where({ id: signup.id })
            .update({ expires_at: new Date(Date.now() - 1000) });

        const res = await api.fetch(route, { method: 'POST', body: { claim_token: claimToken } });

        isSuccess(res.json);
        expect(res.json.data.state).toBe('expired');
    });

    it('describes a claimed signup', async () => {
        const { account, claimToken } = await agentSignup();
        const user = await seeders.seedUser(account.id);
        await agentSignupService.claimAgentSignup(db.knex, { claimToken, userId: user.id });

        const res = await api.fetch(route, { method: 'POST', body: { claim_token: claimToken } });

        isSuccess(res.json);
        expect(res.json.data.state).toBe('claimed');
    });

    it('returns 404 for an unknown token', async () => {
        const res = await api.fetch(route, { method: 'POST', body: { claim_token: 'unknown' } });

        expect(res.res.status).toBe(404);
        expect(res.json).toMatchObject({ error: { code: 'not_found' } });
    });

    it('requires a claim token', async () => {
        // @ts-expect-error invalid body on purpose
        const res = await api.fetch(route, { method: 'POST', body: {} });

        expect(res.res.status).toBe(400);
        expect(res.json).toMatchObject({ error: { code: 'invalid_body' } });
    });
});
