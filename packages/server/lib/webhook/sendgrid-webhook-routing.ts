import crypto from 'node:crypto';

import { NangoError } from '@nangohq/shared';
import { Err, getLogger, Ok } from '@nangohq/utils';

import { isFreshTimestamp } from './signature.js';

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
// A delivery replayed within that window runs again, so dedupe on each event's `sg_event_id`.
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

    // Each event in the batch runs the webhook functions subscribed to its own type.
    const connectionIds = new Set<string>();
    for (const event of body) {
        const response = await nango.executeScriptForWebhooks({
            payload: event,
            webhookType: 'event',
            connectionIdentifierValue: nangoConnectionId,
            propName: 'connectionId'
        });
        for (const id of response?.connectionIds || []) {
            connectionIds.add(id);
        }
    }

    return Ok({
        content: { status: 'success' },
        statusCode: 200,
        connectionIds: Array.from(connectionIds),
        toForward: body
    });
};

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
