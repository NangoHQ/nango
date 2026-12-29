import { randomInt } from 'node:crypto';

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { agentSignupService, environmentService } from '@nangohq/shared';

import { envs } from '../../env.js';
import { isError, isSuccess, runServer } from '../../utils/tests.js';

import type { DBCustomerKey } from '@nangohq/types';
import type * as utilsModule from '@nangohq/utils';

const deployment = vi.hoisted(() => ({ isCloud: false }));

vi.mock('@nangohq/utils', async (importOriginal) => ({
    ...(await importOriginal<typeof utilsModule>()),
    get isCloud() {
        return deployment.isCloud;
    }
}));

let api: Awaited<ReturnType<typeof runServer>>;

function randomIp() {
    return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
}

function rawPost(path: string) {
    return fetch(`${api.url}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': randomIp() }, body: '{}' });
}

async function signUp(body: { agent_name?: string } = {}, ip = randomIp()) {
    return await api.fetch('/agent-signup', { method: 'POST', body, headers: { 'X-Forwarded-For': ip } });
}

describe('POST /agent-signup', () => {
    beforeAll(async () => {
        // The server refuses to start its test mode as cloud, so it only becomes cloud once running.
        api = await runServer();
        deployment.isCloud = true;
    });

    afterAll(() => {
        api.server.close();
    });

    afterEach(() => {
        envs.AGENT_SIGNUP_ENABLED = false;
        envs.AUTH_ALLOW_SIGNUP = true;
        deployment.isCloud = true;
    });

    describe('when disabled', () => {
        it('answers 404, like a route that does not exist', async () => {
            const disabled = await rawPost('/agent-signup');
            const unknown = await rawPost('/agent-signup-unknown');

            expect(disabled.status).toBe(404);
            expect((await disabled.text()).replace('/agent-signup', '')).toBe((await unknown.text()).replace('/agent-signup-unknown', ''));
        });

        it('stays off outside cloud, even when enabled', async () => {
            envs.AGENT_SIGNUP_ENABLED = true;
            deployment.isCloud = false;

            const res = await rawPost('/agent-signup');

            expect(res.status).toBe(404);
        });

        it('stays off where signup is closed, even when enabled', async () => {
            envs.AGENT_SIGNUP_ENABLED = true;
            envs.AUTH_ALLOW_SIGNUP = false;

            const res = await rawPost('/agent-signup');

            expect(res.status).toBe(404);
        });
    });

    describe('when enabled', () => {
        it('creates an account and returns a dev key and a claim link', async () => {
            envs.AGENT_SIGNUP_ENABLED = true;

            const { res, json } = await signUp({ agent_name: 'claude-code' });

            isSuccess(json);
            expect(res.status).toBe(200);
            const { data } = json;
            expect(data.environment.name).toBe('dev');
            expect(data.api_key.expires_at).toBe(data.claim.expires_at);
            expect(data.claim.url).toMatch(/\/claim\/[A-Za-z0-9_-]{43}$/);
            expect(data.instructions).toContain('NANGO_API_KEY');

            const claimToken = data.claim.url.split('/claim/')[1] ?? '';
            const signup = await agentSignupService.getAgentSignupByClaimToken(db.knex, claimToken);
            expect(signup?.agent_name).toBe('claude-code');
        });

        it('accepts a request without a body', async () => {
            envs.AGENT_SIGNUP_ENABLED = true;

            const res = await fetch(`${api.url}/agent-signup`, { method: 'POST', headers: { 'X-Forwarded-For': randomIp() } });

            expect(res.status).toBe(200);
        });

        it('rejects an invalid agent name', async () => {
            envs.AGENT_SIGNUP_ENABLED = true;

            const { res, json } = await signUp({ agent_name: 'claude <script>' });

            isError(json);
            expect(res.status).toBe(400);
            expect(json.error.code).toBe('invalid_body');
        });

        it('returns a key that works in the dev environment until it expires', async () => {
            envs.AGENT_SIGNUP_ENABLED = true;
            const { json } = await signUp();
            isSuccess(json);
            const token = json.data.api_key.secret;

            const before = await api.fetch('/integrations', { method: 'GET', token });
            expect(before.res.status).toBe(200);

            const dev = await environmentService.getByUuidWithoutSecrets(json.data.environment.uuid);
            await db
                .knex<DBCustomerKey>('customer_keys')
                .where({ account_id: dev?.account_id ?? -1, display_name: agentSignupService.AGENT_SETUP_KEY_NAME })
                .update({ expires_at: new Date(Date.now() - 1000) });

            const after = await api.fetch('/integrations', { method: 'GET', token });
            expect(after.res.status).toBe(401);
        });

        it('limits signups per IP', async () => {
            envs.AGENT_SIGNUP_ENABLED = true;
            const ip = randomIp();

            for (let i = 0; i < envs.AGENT_SIGNUP_RATE_LIMIT_PER_DAY; i++) {
                const { res } = await signUp({}, ip);
                expect(res.status).toBe(200);
            }
            const { res, json } = await signUp({}, ip);

            isError(json);
            expect(res.status).toBe(429);
            expect(json.error.code).toBe('too_many_request');
        });
    });
});
