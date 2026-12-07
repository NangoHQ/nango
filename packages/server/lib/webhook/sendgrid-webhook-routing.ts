import crypto from 'node:crypto';

import { getKVStore } from '@nangohq/kvstore';
import { NangoError } from '@nangohq/shared';
import { Err, getLogger, Ok } from '@nangohq/utils';

import { isFreshTimestamp } from './signature.js';

import type { InternalNango } from './internal-nango.js';
import type { WebhookHandler } from './types.js';

const logger = getLogger('Webhook.SendGrid');

/** SendGrid posts a batch of events, each with its own `event` type. https://www.twilio.com/docs/sendgrid/for-developers/tracking-events/event */
export type SendGridWebhookPayload = {
    email: string;
    timestamp: number;
    event: 'processed' | 'dropped' | 'delivered' | 'deferred' | 'bounce' | 'open' | 'click' | 'spamreport' | 'unsubscribe' | (string & {});
    sg_event_id: string;
    sg_message_id?: string;
    [key: string]: unknown;
}[];

const SIGNATURE_HEADER = 'x-twilio-email-event-webhook-signature';
const TIMESTAMP_HEADER = 'x-twilio-email-event-webhook-timestamp';
// SendGrid retries failed deliveries for up to 24 hours, and a retry isn't signed again: a real retry after a 500
// came with the first attempt's timestamp and signature. So a signature is accepted for that long (plus some clock
// skew) and no longer.
const TOLERANCE_SECONDS = 24 * 60 * 60 + 5 * 60;

// SendGrid signs `{timestamp}{rawBody}` with ECDSA P-256 over SHA-256 and sends the base64 DER signature. The
// end user stores the webhook's verification key as the connection's `webhookSecret`: the base64 DER public key
// the dashboard shows, or the same key wrapped in PEM `-----BEGIN PUBLIC KEY-----` lines, as SendGrid's helpers take it.
// https://www.twilio.com/docs/sendgrid/for-developers/tracking-events/getting-started-event-webhook-security-features
// A delivery can be retried or replayed within that window, so each event is handled once per `sg_event_id` (below).
// The payload carries no account identifier, so each webhook is registered with `?nangoConnectionId=`.
const route: WebhookHandler<SendGridWebhookPayload> = async (nango, headers, body, rawBody, query) => {
    const nangoConnectionId = query?.['nangoConnectionId'];
    if (!nangoConnectionId) {
        return Err(new NangoError('webhook_missing_connection_id'));
    }

    const signature = headers[SIGNATURE_HEADER];
    const timestamp = headers[TIMESTAMP_HEADER];
    if (!signature || !timestamp) {
        return Err(new NangoError('webhook_missing_signature'));
    }
    if (!Array.isArray(body) || body.length === 0) {
        return Err(new NangoError('webhook_invalid_body'));
    }

    // An unknown connection, one without a key and a wrong signature all return the same error, so the
    // endpoint can't be used to check which connection ids exist.
    const connection = await nango.getConnectionForWebhook(nangoConnectionId);
    // TODO: NAN-6927 move off metadata
    const verificationKey = connection?.metadata?.['webhookSecret'];
    const key = typeof verificationKey === 'string' && verificationKey ? readVerificationKey(verificationKey) : null;
    if (typeof verificationKey === 'string' && verificationKey && !key) {
        // Every delivery fails until the key is fixed, so say why. Never log the key itself.
        logger.error('SendGrid verification key is not an EC public key', { configId: nango.integration.id, connectionId: nangoConnectionId });
    }
    if (!key || !isFreshTimestamp(timestamp, TOLERANCE_SECONDS) || !verifySignature({ key, payload: `${timestamp}${rawBody}`, signature })) {
        return Err(new NangoError('webhook_invalid_signature'));
    }

    // Each event in the batch runs the webhook functions subscribed to its own type. An event already handled, by an
    // earlier delivery or a retry of a batch that failed partway, is skipped and not forwarded again.
    const connectionIds = new Set<string>();
    const toForward: SendGridWebhookPayload = [];
    for (const event of body) {
        const claim = await claimEvent(nango, nangoConnectionId, event.sg_event_id);
        if (claim === null) {
            continue;
        }
        let response;
        try {
            response = await nango.executeScriptForWebhooks({
                payload: event,
                webhookType: 'event',
                connectionIdentifierValue: nangoConnectionId,
                propName: 'connectionId'
            });
        } catch (err) {
            // Let SendGrid's retry handle this event again.
            await releaseClaim(claim);
            throw err;
        }
        for (const id of response?.connectionIds || []) {
            connectionIds.add(id);
        }
        toForward.push(event);
    }

    if (toForward.length === 0) {
        return Ok({ content: null, statusCode: 204 });
    }

    return Ok({
        content: { status: 'success' },
        statusCode: 200,
        connectionIds: Array.from(connectionIds),
        toForward
    });
};

interface EventClaim {
    key: string;
    token: string;
}

/**
 * Claims an event so it's handled once while a signature naming it is still accepted. Returns null when the event was
 * already claimed, and undefined when it can't be deduped (no `sg_event_id`, or the store failed), so it's handled anyway.
 */
async function claimEvent(nango: InternalNango, connectionId: string, eventId: unknown): Promise<EventClaim | null | undefined> {
    if (typeof eventId !== 'string' || !eventId) {
        return undefined;
    }
    const key = `sendgrid:webhook:dedupe:${nango.integration.id}:${connectionId}:${eventId}`;
    const token = crypto.randomUUID();
    try {
        const store = await getKVStore();
        await store.set(key, token, { canOverride: false, ttlMs: TOLERANCE_SECONDS * 1000 });
        return { key, token };
    } catch (err) {
        if (err instanceof Error && err.message === 'set_key_already_exists') {
            return null;
        }
        logger.error('SendGrid webhook dedupe claim failed', { error: err, configId: nango.integration.id, connectionId });
        return undefined;
    }
}

async function releaseClaim(claim: EventClaim | undefined): Promise<void> {
    if (!claim) {
        return;
    }
    try {
        const store = await getKVStore();
        await store.deleteIfValueEquals(claim.key, claim.token);
    } catch (err) {
        logger.error('SendGrid webhook dedupe release failed', { error: err, key: claim.key });
    }
}

function readVerificationKey(verificationKey: string): crypto.KeyObject | null {
    try {
        const key = verificationKey.includes('-----BEGIN')
            ? crypto.createPublicKey({ key: verificationKey, format: 'pem' })
            : crypto.createPublicKey({ key: Buffer.from(verificationKey, 'base64'), format: 'der', type: 'spki' });
        return key.asymmetricKeyType === 'ec' ? key : null;
    } catch {
        return null;
    }
}

function verifySignature({ key, payload, signature }: { key: crypto.KeyObject; payload: string; signature: string }): boolean {
    try {
        return crypto.verify('sha256', Buffer.from(payload, 'utf8'), key, Buffer.from(signature, 'base64'));
    } catch {
        return false;
    }
}

export default route;
