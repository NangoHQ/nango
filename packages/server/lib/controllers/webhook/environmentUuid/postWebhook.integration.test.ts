import crypto from 'node:crypto';
import { once } from 'node:events';
import { Agent, createServer } from 'node:http';
import { Agent as HttpsAgent } from 'node:https';
import { json } from 'node:stream/consumers';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import { externalWebhookService, seeders } from '@nangohq/shared';

import { runServer } from '../../../utils/tests.js';

import type * as EgressModule from '@nangohq/egress';
import type { AddressInfo } from 'node:net';

// Loopback is always blocked by production egress policy. Only bypass that boundary:
// routing, signature verification, storage, and delivery still use their real implementations.
vi.mock('@nangohq/egress', async (importOriginal) => {
    const actual = await importOriginal<typeof EgressModule>();
    return {
        ...actual,
        isOutboundUrlAllowed: (url: string, policy: EgressModule.OutboundUrlPolicy) =>
            new URL(url).hostname === '127.0.0.1' || actual.isOutboundUrlAllowed(url, policy),
        getSafeHttpAgents: () => ({ httpAgent: new Agent(), httpsAgent: new HttpsAgent() })
    };
});

const secret = 'twitter-oauth2-client-secret';
const userId = '2244994945';
const signatureHeader = 'X-Twitter-Webhooks-Signature-OAuth2';
const crcToken = 'A'.repeat(48);
const nonce = '123456789';

function sign(value: string, key = secret): string {
    return `sha256=${crypto.createHmac('sha256', key).update(value).digest('base64')}`;
}

function event(id = userId) {
    return {
        data: {
            event_uuid: crypto.randomUUID(),
            event_type: 'profile.update.bio',
            filter: { user_id: id },
            payload: { before: 'Old bio', after: 'New bio' },
            tag: 'profile changes'
        }
    };
}

let api: Awaited<ReturnType<typeof runServer>>;
let webhookUrl: string;
let noSecretUrl: string;
const deliveries: { path: string | undefined; body: unknown }[] = [];
const receiver = createServer((req, res) => {
    void json(req).then((body: unknown) => {
        deliveries.push({ path: req.url, body });
        res.writeHead(200).end();
    });
});

async function post(body: unknown, options: { signature?: string; url?: string; rawBody?: string } = {}) {
    const rawBody = options.rawBody ?? JSON.stringify(body);
    return fetch(options.url ?? webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [signatureHeader]: options.signature ?? sign(rawBody) },
        body: rawBody
    });
}

async function expectNoForward() {
    // Forwarding is asynchronous after the public route has responded.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(deliveries).toEqual([]);
}

describe('Twitter v2 public webhook ingress', () => {
    beforeAll(async () => {
        api = await runServer();
        receiver.listen(0, '127.0.0.1');
        await once(receiver, 'listening');
        const target = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}`;
        const { env } = await seeders.seedAccountEnvAndUser({ plan: { has_webhooks_forward: true, has_webhooks_script: false } });
        const config = await seeders.createConfigSeed(env, 'twitter-v2', 'twitter-v2', { oauth_client_secret: secret });
        await seeders.createConfigSeed(env, 'no-secret', 'twitter-v2');
        (await externalWebhookService.upsert(db.knex, { environment_id: env.id, data: { primary_url: `${target}/main` } })).unwrap();
        webhookUrl = `${api.url}/webhook/${env.uuid}/${config.unique_key}`;
        noSecretUrl = `${api.url}/webhook/${env.uuid}/no-secret`;

        await seeders.createConnectionSeed({ env, provider: config.unique_key, connectionId: 'alice', metadata: { userId } });
        await seeders.createConnectionSeed({ env, provider: config.unique_key, connectionId: 'bob', metadata: { userId: '987654321' } });
        await seeders.createConnectionSeed({ env, provider: config.unique_key, connectionId: 'unconfigured' });
        for (const connectionId of ['shared-user-1', 'shared-user-2']) {
            await seeders.createConnectionSeed({ env, provider: config.unique_key, connectionId, metadata: { userId: '444444444' } });
        }
        // The same user on a different integration or environment must never receive this event.
        await seeders.createConnectionSeed({ env, provider: 'no-secret', connectionId: 'other-integration', metadata: { userId } });
        const { env: otherEnv } = await seeders.seedAccountEnvAndUser();
        await seeders.createConfigSeed(otherEnv, 'twitter-v2', 'twitter-v2', { oauth_client_secret: secret });
        await seeders.createConnectionSeed({ env: otherEnv, provider: 'twitter-v2', connectionId: 'other-environment', metadata: { userId } });
    });

    afterAll(() => {
        api?.server.close();
        receiver.close();
    });

    beforeEach(() => {
        deliveries.length = 0;
    });

    it('answers a signed GET CRC challenge without forwarding it', async () => {
        const query = `crc_token=${crcToken}&nonce=${nonce}`;
        const response = await fetch(`${webhookUrl}?${query}`, { headers: { [signatureHeader]: sign(query) } });
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ response_token: sign(crcToken) });
        expect(response.headers.get('content-type')).toContain('application/json');
        await expectNoForward();
    });

    it.each(['', 'A'.repeat(47), 'A'.repeat(49), '{"data":{"event_type":"post.create"}}', `${'A'.repeat(47)}!`])(
        'rejects invalid CRC token %j without signing or forwarding it',
        async (token) => {
            const params = new URLSearchParams({ crc_token: token, nonce });
            const response = await fetch(`${webhookUrl}?${params}`, {
                headers: { [signatureHeader]: sign(`crc_token=${token}&nonce=${nonce}`) }
            });
            expect(response.status).toBe(400);
            expect(await response.json()).toEqual({ error: 'invalid_crc_query' });
            await expectNoForward();
        }
    );

    it('requires the signed CRC nonce', async () => {
        const response = await fetch(`${webhookUrl}?crc_token=${crcToken}`, { headers: { [signatureHeader]: sign(crcToken) } });
        expect(response.status).toBe(400);
        await expectNoForward();
    });

    it.each(['', 'sha256=wrong', sign(`crc_token=${crcToken}&nonce=${nonce}`, 'other-client-secret')])(
        'rejects a CRC with missing or invalid authentication: %j',
        async (signature) => {
            const response = await fetch(`${webhookUrl}?crc_token=${crcToken}&nonce=${nonce}`, { headers: { [signatureHeader]: signature } });
            expect(response.status).toBe(401);
            await expectNoForward();
        }
    );

    it('routes by the signed subscription user, preserving the original event', async () => {
        const body = event();
        const response = await post(body, { url: `${webhookUrl}?nangoConnectionId=bob` });
        expect(response.status).toBe(200);
        await expect
            .poll(() => deliveries)
            .toEqual([
                {
                    path: '/main',
                    body: { type: 'forward', from: 'twitter-v2', providerConfigKey: 'twitter-v2', connectionId: 'alice', payload: body }
                }
            ]);
    });

    it('uses filter.user_id rather than the actor within a private event', async () => {
        const body = {
            data: { ...event('987654321').data, event_type: 'dm.received', payload: { sender_id: userId, text: 'Private message' } }
        };
        expect((await post(body)).status).toBe(200);
        await expect
            .poll(() => deliveries.map((delivery) => delivery.body))
            .toEqual([{ type: 'forward', from: 'twitter-v2', providerConfigKey: 'twitter-v2', connectionId: 'bob', payload: body }]);
    });

    it('forwards to every connection belonging to the subscribed user', async () => {
        const body = event('444444444');
        expect((await post(body)).status).toBe(200);
        await expect.poll(() => deliveries.length).toBe(2);
        expect(deliveries.map((delivery) => delivery.body)).toEqual(
            expect.arrayContaining(
                ['shared-user-1', 'shared-user-2'].map((connectionId) => ({
                    type: 'forward',
                    from: 'twitter-v2',
                    providerConfigKey: 'twitter-v2',
                    connectionId,
                    payload: body
                }))
            )
        );
    });

    it('verifies the original request bytes, including whitespace and Unicode', async () => {
        const body = event();
        body.data.payload.after = 'Hello 🌍';
        const rawBody = JSON.stringify(body, null, 2);
        expect((await post(body, { rawBody })).status).toBe(200);
        await expect.poll(() => deliveries.length).toBe(1);
        expect(deliveries[0]?.body).toMatchObject({ connectionId: 'alice', payload: body });
    });

    it.each(['', 'sha256=bad', 'sha1=bad', 'sha256=!!!!!!!!'])('rejects a missing or malformed event signature: %j', async (signature) => {
        expect((await post(event(), { signature })).status).toBe(401);
        await expectNoForward();
    });

    it('rejects signatures from another app and modified event bodies', async () => {
        const body = event();
        expect((await post(body, { signature: sign(JSON.stringify(body), 'other-client-secret') })).status).toBe(401);
        const signature = sign(JSON.stringify(body));
        body.data.filter.user_id = '987654321';
        expect((await post(body, { signature })).status).toBe(401);
        await expectNoForward();
    });

    it('does not accept the legacy OAuth 1.0 signature header', async () => {
        const rawBody = JSON.stringify(event());
        const response = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Twitter-Webhooks-Signature': sign(rawBody) },
            body: rawBody
        });
        expect(response.status).toBe(401);
        await expectNoForward();
    });

    it.each(['GET', 'POST'])('reports a configuration error for %s without an OAuth client secret', async (method) => {
        const query = `crc_token=${crcToken}&nonce=${nonce}`;
        const response =
            method === 'GET'
                ? await fetch(`${noSecretUrl}?${query}`, { headers: { [signatureHeader]: sign(query) } })
                : await post(event(), { url: noSecretUrl });
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: 'Invalid webhook secret configuration' });
        await expectNoForward();
    });

    it.each(['GET', 'POST'])('reports a missing signature for %s with a configured OAuth client secret', async (method) => {
        const response =
            method === 'GET'
                ? await fetch(`${webhookUrl}?crc_token=${crcToken}&nonce=${nonce}`)
                : await fetch(webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event()) });
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ error: 'Missing webhook signature' });
        await expectNoForward();
    });

    it.each([
        {},
        { for_user_id: userId, tweet_create_events: [] },
        { data: { event_type: 'profile.update.bio', filter: {} } },
        { data: { event_type: 'profile.update.bio', filter: { user_id: 2244994945 } } },
        { data: { event_type: 'profile.update.bio', filter: { user_id: '' } } },
        { data: { event_type: '', filter: { user_id: userId } } },
        { data: { event_type: 'trends.new', filter: { keyword: 'nango' } } }
    ])('rejects unsupported or malformed event envelopes without broadcasting: %j', async (body) => {
        expect((await post(body)).status).toBe(400);
        await expectNoForward();
    });

    it('acknowledges an unmatched user without forwarding an unattributed event', async () => {
        expect((await post(event('1234567890'))).status).toBe(200);
        await expectNoForward();
    });
});
