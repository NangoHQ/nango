import crypto from 'node:crypto';

import qs from 'qs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InMemoryKVStore } from '@nangohq/kvstore';
import { logContextGetter } from '@nangohq/logs';
import { seeders } from '@nangohq/shared';
import { getTestConfig } from '@nangohq/shared/lib/seeders/config.seeder.js';

import { connectionIdSchema } from '../helpers/validation.js';
import { InternalNango } from './internal-nango.js';
import route from './sendgrid-webhook-routing.js';

import type { SendGridWebhookPayload } from './sendgrid-webhook-routing.js';
import type * as NangoKVStore from '@nangohq/kvstore';

const kvStoreRef = vi.hoisted(() => ({ current: null as InMemoryKVStore | null }));
vi.mock('@nangohq/kvstore', async (importOriginal) => {
    const actual = await importOriginal<typeof NangoKVStore>();
    return { ...actual, getKVStore: () => (kvStoreRef.current ? Promise.resolve(kvStoreRef.current) : Promise.reject(new Error('store unavailable'))) };
});

const logError = vi.hoisted(() => vi.fn());
vi.mock('@nangohq/utils', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getLogger: () => ({ error: logError, warning: vi.fn(), info: vi.fn(), debug: vi.fn() })
}));

const CONNECTION_ID = 'my-connection-id';
const QUERY = { nangoConnectionId: CONNECTION_ID };
// Allowed by connectionIdSchema.
const AWKWARD_CONNECTION_ID = 'tenant:1/a b@x+y';

function keyPair(namedCurve = 'prime256v1') {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve });
    return {
        privateKey,
        verificationKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
        pem: publicKey.export({ format: 'pem', type: 'spki' }) as string
    };
}

const OURS = keyPair();
const THEIRS = keyPair();

function getNangoMock({ verificationKey = OURS.verificationKey as unknown, connectionExists = true } = {}) {
    const nango = new InternalNango({
        team: seeders.getTestTeam(),
        environment: seeders.getTestEnvironment(),
        plan: seeders.getTestPlan(),
        integration: getTestConfig({ provider: 'sendgrid' }),
        request: { method: 'POST', path: '/webhook', headers: {}, query: {}, body: null },
        logContextGetter
    });
    const getConnection = vi
        .spyOn(nango, 'getConnectionForWebhook')
        .mockImplementation((connectionId: string) =>
            Promise.resolve(connectionExists ? { connectionId, metadata: verificationKey !== null ? { webhookSecret: verificationKey } : null } : null)
        );
    const execute = vi.spyOn(nango, 'executeScriptForWebhooks').mockResolvedValue({ connectionIds: [CONNECTION_ID], connectionMetadata: {} });

    return { nango, getConnection, execute };
}

function sign(rawBody: string, { privateKey = OURS.privateKey, timestamp = String(Math.floor(Date.now() / 1000)) } = {}): Record<string, string> {
    const signature = crypto.sign('sha256', Buffer.from(`${timestamp}${rawBody}`), privateKey).toString('base64');
    return { 'x-twilio-email-event-webhook-signature': signature, 'x-twilio-email-event-webhook-timestamp': timestamp };
}

const BODY: SendGridWebhookPayload = [
    { email: 'a@example.com', timestamp: 1763900000, event: 'delivered', sg_event_id: 'evt_1', sg_message_id: 'msg_1' },
    { email: 'b@example.com', timestamp: 1763900001, event: 'open', sg_event_id: 'evt_2', sg_message_id: 'msg_2' }
];
const RAW_BODY = JSON.stringify(BODY);

describe('SendGrid webhook routing', () => {
    beforeEach(() => {
        kvStoreRef.current = new InMemoryKVStore();
    });

    afterEach(async () => {
        await kvStoreRef.current?.destroy();
    });

    it("routes each event of a batch by nangoConnectionId, verified with that connection's own key", async () => {
        const { nango, getConnection, execute } = getNangoMock();

        const result = await route(nango, sign(RAW_BODY), BODY, RAW_BODY, QUERY);

        expect(result.isOk()).toBe(true);
        expect(getConnection).toHaveBeenCalledWith(CONNECTION_ID);
        expect(execute).toHaveBeenCalledTimes(2);
        expect(execute).toHaveBeenNthCalledWith(1, {
            payload: BODY[0],
            webhookType: 'event',
            connectionIdentifierValue: CONNECTION_ID,
            propName: 'connectionId'
        });
        expect(execute).toHaveBeenNthCalledWith(2, {
            payload: BODY[1],
            webhookType: 'event',
            connectionIdentifierValue: CONNECTION_ID,
            propName: 'connectionId'
        });
        expect(result.isOk() && result.value).toMatchObject({ statusCode: 200, connectionIds: [CONNECTION_ID], toForward: BODY });
    });

    // A connection id may hold characters a URL treats specially. The webhook URL carries it URL-encoded, and the
    // server's query parser (qs, see server.ts) decodes it before the router sees it.
    it.each([
        ['percent-encoded', encodeURIComponent(AWKWARD_CONNECTION_ID)],
        ['form-encoded', new URLSearchParams({ id: AWKWARD_CONNECTION_ID }).toString().slice('id='.length)]
    ])('routes by a connection id with characters a URL makes awkward, sent %s', async (_encoding, encoded) => {
        expect(connectionIdSchema.parse(AWKWARD_CONNECTION_ID)).toBe(AWKWARD_CONNECTION_ID);
        const query = qs.parse(`nangoConnectionId=${encoded}`) as Record<string, string>;
        expect(query).toEqual({ nangoConnectionId: AWKWARD_CONNECTION_ID });
        const { nango, getConnection, execute } = getNangoMock();

        const result = await route(nango, sign(RAW_BODY), BODY, RAW_BODY, query);

        expect(result.isOk()).toBe(true);
        expect(getConnection).toHaveBeenCalledWith(AWKWARD_CONNECTION_ID);
        expect(execute).toHaveBeenCalledTimes(2);
        expect(execute).toHaveBeenCalledWith(expect.objectContaining({ connectionIdentifierValue: AWKWARD_CONNECTION_ID }));
    });

    it.each([
        ['wrapped in PEM lines', OURS.pem],
        ['wrapped in PEM lines with Windows line endings', OURS.pem.replace(/\n/g, '\r\n')],
        ['pasted with surrounding whitespace', `  ${OURS.verificationKey}\n`]
    ])('accepts a verification key %s', async (_case, verificationKey) => {
        const { nango, execute } = getNangoMock({ verificationKey });

        const result = await route(nango, sign(RAW_BODY), BODY, RAW_BODY, QUERY);

        expect(result.isOk()).toBe(true);
        expect(execute).toHaveBeenCalledTimes(2);
    });

    it('rejects a delivery signed with another key when the connection holds a PEM key', async () => {
        const { nango, execute } = getNangoMock({ verificationKey: OURS.pem });

        const result = await route(nango, sign(RAW_BODY, { privateKey: THEIRS.privateKey }), BODY, RAW_BODY, QUERY);

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_invalid_signature' });
        expect(execute).not.toHaveBeenCalled();
    });

    it('accepts a retry signed within the 24 hours SendGrid retries for, since it may not sign retries again', async () => {
        const { nango, execute } = getNangoMock();

        const result = await route(nango, sign(RAW_BODY, { timestamp: String(Math.floor(Date.now() / 1000) - 23 * 60 * 60) }), BODY, RAW_BODY, QUERY);

        expect(result.isOk()).toBe(true);
        expect(execute).toHaveBeenCalledTimes(2);
    });

    it('rejects a delivery signed more than 24 hours ago, so a captured batch cannot be replayed later', async () => {
        const { nango, execute } = getNangoMock();

        const result = await route(nango, sign(RAW_BODY, { timestamp: String(Math.floor(Date.now() / 1000) - 25 * 60 * 60) }), BODY, RAW_BODY, QUERY);

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_invalid_signature' });
        expect(execute).not.toHaveBeenCalled();
    });

    it.each([
        ['an empty batch', []],
        ['a body that is not a batch', { email: 'a@example.com', event: 'delivered' }]
    ])('rejects %s before looking up the connection', async (_name, body) => {
        const { nango, getConnection, execute } = getNangoMock();
        const rawBody = JSON.stringify(body);

        const result = await route(nango, sign(rawBody), body as never, rawBody, QUERY);

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_invalid_body' });
        expect(getConnection).not.toHaveBeenCalled();
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects a webhook without nangoConnectionId', async () => {
        const { nango, getConnection, execute } = getNangoMock();

        const result = await route(nango, sign(RAW_BODY), BODY, RAW_BODY, {});

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_missing_connection_id' });
        expect(getConnection).not.toHaveBeenCalled();
        expect(execute).not.toHaveBeenCalled();
    });

    it.each([
        ['signature', 'x-twilio-email-event-webhook-signature'],
        ['timestamp', 'x-twilio-email-event-webhook-timestamp']
    ])('rejects a webhook without its %s', async (_case, header) => {
        const { nango, getConnection, execute } = getNangoMock();
        const { [header]: _removed, ...headers } = sign(RAW_BODY);

        const result = await route(nango, headers, BODY, RAW_BODY, QUERY);

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_missing_signature' });
        expect(getConnection).not.toHaveBeenCalled();
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects a delivery signed with another key', async () => {
        const { nango, execute } = getNangoMock();

        const result = await route(nango, sign(RAW_BODY, { privateKey: THEIRS.privateKey }), BODY, RAW_BODY, QUERY);

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_invalid_signature' });
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects a tampered body', async () => {
        const { nango, execute } = getNangoMock();
        const tampered = JSON.stringify([{ ...BODY[0], event: 'bounce' }]);

        const result = await route(nango, sign(RAW_BODY), JSON.parse(tampered) as SendGridWebhookPayload, tampered, QUERY);

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_invalid_signature' });
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects a changed timestamp, which is part of what is signed', async () => {
        const { nango, execute } = getNangoMock();
        // Both timestamps are fresh, so only the signature can reject the request.
        const signedAt = Math.floor(Date.now() / 1000) - 60;
        const headers = sign(RAW_BODY, { timestamp: String(signedAt) });
        headers['x-twilio-email-event-webhook-timestamp'] = String(signedAt + 1);

        const result = await route(nango, headers, BODY, RAW_BODY, QUERY);

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_invalid_signature' });
        expect(execute).not.toHaveBeenCalled();
    });

    // An unknown connection, one without a key, a key that is not one and a wrong signature look the same, so
    // the endpoint can't be used to tell which connections exist or have a key. None of them is logged, since a bad
    // key would otherwise log on every delivery SendGrid sends until it's fixed.
    it.each([
        ['does not exist', { connectionExists: false }],
        ['has no verification key', { verificationKey: null }],
        ['has a key that is not a string', { verificationKey: 1234567890123456 }],
        ['has a key that is not a public key', { verificationKey: Buffer.from('not-a-key').toString('base64') }],
        ['has a PEM block that is not a public key', { verificationKey: '-----BEGIN PUBLIC KEY-----\nnot-a-key\n-----END PUBLIC KEY-----\n' }],
        [
            'has a public key that is not an EC key',
            { verificationKey: crypto.generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).toString('base64') }
        ]
    ])('rejects when the connection %s, like a wrong signature, without logging', async (_case, options) => {
        logError.mockClear();
        const { nango, execute } = getNangoMock(options);

        const result = await route(nango, sign(RAW_BODY), BODY, RAW_BODY, QUERY);

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_invalid_signature' });
        expect(execute).not.toHaveBeenCalled();
        expect(logError).not.toHaveBeenCalled();
    });

    it('does not log for a good key and a wrong signature', async () => {
        logError.mockClear();
        const { nango } = getNangoMock();

        await route(nango, sign(RAW_BODY, { privateKey: THEIRS.privateKey }), BODY, RAW_BODY, QUERY);

        expect(logError).not.toHaveBeenCalled();
    });

    describe('when an event arrives more than once', () => {
        it('handles a retried batch once, and accepts the retry without forwarding it', async () => {
            const { nango, execute } = getNangoMock();
            const headers = sign(RAW_BODY);

            const first = await route(nango, headers, BODY, RAW_BODY, QUERY);
            const retry = await route(nango, headers, BODY, RAW_BODY, QUERY);

            expect(first.isOk() && first.value).toMatchObject({ statusCode: 200, toForward: BODY });
            expect(retry.isOk() && retry.value).toEqual({ content: null, statusCode: 204 });
            expect(execute).toHaveBeenCalledTimes(2);
        });

        it('handles and forwards only the events of a new batch it has not seen', async () => {
            const { nango, execute } = getNangoMock();
            await route(nango, sign(RAW_BODY), BODY, RAW_BODY, QUERY);
            execute.mockClear();
            const fresh = { email: 'c@example.com', timestamp: 1763900002, event: 'click', sg_event_id: 'evt_3' };
            const next: SendGridWebhookPayload = [...BODY.slice(1), fresh];
            const raw = JSON.stringify(next);

            const result = await route(nango, sign(raw), next, raw, QUERY);

            expect(execute).toHaveBeenCalledTimes(1);
            expect(execute).toHaveBeenCalledWith(expect.objectContaining({ payload: fresh }));
            expect(result.isOk() && result.value).toMatchObject({ statusCode: 200, toForward: [fresh] });
        });

        it('runs and forwards on retry every event of a batch that failed partway, including the ones before', async () => {
            const { nango, execute } = getNangoMock();
            const headers = sign(RAW_BODY);
            execute.mockResolvedValueOnce({ connectionIds: [CONNECTION_ID], connectionMetadata: {} }).mockRejectedValueOnce(new Error('script failed'));

            await expect(route(nango, headers, BODY, RAW_BODY, QUERY)).rejects.toThrow('script failed');
            execute.mockClear();
            const retry = await route(nango, headers, BODY, RAW_BODY, QUERY);

            expect(execute.mock.calls.map(([args]) => args.payload)).toEqual(BODY);
            expect(retry.isOk() && retry.value).toMatchObject({ statusCode: 200, toForward: BODY });
        });

        it('keeps skipping events an earlier delivery handled when a later batch fails partway', async () => {
            const { nango, execute } = getNangoMock();
            await route(nango, sign(RAW_BODY), BODY, RAW_BODY, QUERY);
            const fresh = { email: 'c@example.com', timestamp: 1763900002, event: 'click', sg_event_id: 'evt_3' };
            const next: SendGridWebhookPayload = [...BODY.slice(0, 1), fresh];
            const raw = JSON.stringify(next);
            const headers = sign(raw);
            execute.mockClear().mockRejectedValueOnce(new Error('script failed'));

            await expect(route(nango, headers, next, raw, QUERY)).rejects.toThrow('script failed');
            execute.mockClear();
            const retry = await route(nango, headers, next, raw, QUERY);

            expect(execute.mock.calls.map(([args]) => args.payload)).toEqual([fresh]);
            expect(retry.isOk() && retry.value).toMatchObject({ statusCode: 200, toForward: [fresh] });
        });

        it('keeps one connection from claiming events of the same id sent to another', async () => {
            const { nango, execute } = getNangoMock();

            await route(nango, sign(RAW_BODY), BODY, RAW_BODY, QUERY);
            await route(nango, sign(RAW_BODY), BODY, RAW_BODY, { nangoConnectionId: 'another-connection' });

            expect(execute).toHaveBeenCalledTimes(4);
        });

        it('handles events without an sg_event_id every time, since it cannot tell them apart', async () => {
            const { nango, execute } = getNangoMock();
            const anonymous = [{ email: 'a@example.com', timestamp: 1763900000, event: 'delivered' }] as unknown as SendGridWebhookPayload;
            const raw = JSON.stringify(anonymous);

            await route(nango, sign(raw), anonymous, raw, QUERY);
            await route(nango, sign(raw), anonymous, raw, QUERY);

            expect(execute).toHaveBeenCalledTimes(2);
        });

        it('still handles events, and logs, when the store cannot be reached', async () => {
            await kvStoreRef.current?.destroy();
            kvStoreRef.current = null;
            logError.mockClear();
            const { nango, execute } = getNangoMock();

            const result = await route(nango, sign(RAW_BODY), BODY, RAW_BODY, QUERY);

            expect(result.isOk() && result.value).toMatchObject({ statusCode: 200, toForward: BODY });
            expect(execute).toHaveBeenCalledTimes(2);
            expect(logError).toHaveBeenCalledWith('SendGrid webhook dedupe claim failed', expect.objectContaining({ connectionId: CONNECTION_ID }));
        });
    });
});
