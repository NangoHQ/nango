import crypto from 'node:crypto';

import * as z from 'zod';

import { NangoError } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import { safeCompare } from './signature.js';

import type { WebhookHandler } from './types.js';

const crcQuery = z.object({
    crc_token: z.string().regex(/^[A-Za-z0-9_-]{48}$/),
    nonce: z.string().min(1)
});

const activityEvent = z.looseObject({
    data: z.looseObject({
        event_type: z.string().min(1),
        filter: z.looseObject({ user_id: z.string().regex(/^\d+$/) })
    })
});

// X signs events and CRC requests with the app's OAuth 2.0 client secret, not a user token.
// https://docs.x.com/x-api/webhooks/quickstart
const route: WebhookHandler<unknown> = async (nango, headers, body, rawBody, query) => {
    const secret = nango.integration.oauth_client_secret;
    if (!secret) {
        return Err(new NangoError('webhook_invalid_secret'));
    }

    const signature = headers['x-twitter-webhooks-signature-oauth2'];
    if (!signature) {
        return Err(new NangoError('webhook_missing_signature'));
    }

    const isChallenge = nango.request.method === 'GET';
    const challenge = isChallenge ? crcQuery.safeParse(query) : undefined;
    if (challenge && !challenge.success) {
        return Ok({ statusCode: 400, content: { error: 'invalid_crc_query' } });
    }

    const payload = challenge?.success ? `crc_token=${challenge.data.crc_token}&nonce=${challenge.data.nonce}` : rawBody;
    const expected = `sha256=${crypto.createHmac('sha256', secret).update(payload).digest('base64')}`;
    if (!safeCompare(expected, signature)) {
        return Err(new NangoError('webhook_invalid_signature'));
    }

    if (challenge?.success) {
        // Restricting the token format also prevents this endpoint becoming an event-signing oracle.
        const responseToken = `sha256=${crypto.createHmac('sha256', secret).update(challenge.data.crc_token).digest('base64')}`;
        return Ok({ statusCode: 200, content: { response_token: responseToken }, noForward: true });
    }

    const event = activityEvent.safeParse(body);
    if (!event.success) {
        return Ok({ statusCode: 400, content: { error: 'invalid_activity_event' } });
    }

    const response = await nango.executeScriptForWebhooks({
        payload: event.data,
        webhookTypeValue: event.data.data.event_type,
        connectionIdentifierValue: event.data.data.filter.user_id,
        propName: 'metadata.userId'
    });

    // Do not forward an unattributed event if this app has no connection for the subscribed user.
    if (response.connectionIds.length === 0) {
        return Ok({ statusCode: 200, content: { status: 'success' }, noForward: true });
    }

    return Ok({ statusCode: 200, content: { status: 'success' }, connectionIds: response.connectionIds, toForward: body });
};

export default route;
