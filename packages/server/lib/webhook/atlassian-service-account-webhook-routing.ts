import { NangoError } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import { validateHmacSignature } from './signature.js';

import type { WebhookHandler } from './types.js';

const SIGNATURE_HEADER = 'x-hub-signature';

// Service accounts can't register Jira dynamic webhooks, so a Jira admin on each customer's site creates an admin
// webhook. That admin can read the webhook's secret, so it can't be shared across the integration: an admin of one
// site could then sign events naming another site and have them routed to that site's connection. Each webhook is
// registered with `?nangoConnectionId=` and verified against the secret stored on that connection.
// Jira signs the raw body with HMAC-SHA256 and sends it as `X-Hub-Signature: sha256=<hex>`.
// https://developer.atlassian.com/cloud/jira/platform/webhooks/#secure-admin-webhooks
const route: WebhookHandler<Record<string, unknown>> = async (nango, headers, body, rawBody, query) => {
    const nangoConnectionId = query?.['nangoConnectionId'];
    if (!nangoConnectionId) {
        return Err(new NangoError('webhook_missing_connection_id'));
    }

    const signature = headers[SIGNATURE_HEADER];
    if (!signature) {
        return Err(new NangoError('webhook_missing_signature'));
    }

    // An unknown connection, one without a secret and a wrong signature all return the same error, so the endpoint
    // can't be used to check which connection ids exist.
    const connection = await nango.getConnectionForWebhook(nangoConnectionId);
    // TODO: NAN-6927 move off metadata
    const secret = connection?.metadata?.['webhookSecret'];
    if (typeof secret !== 'string' || !secret || !validateHmacSignature({ secret, rawBody, signature, prefix: 'sha256=' })) {
        return Err(new NangoError('webhook_invalid_signature'));
    }

    const response = await nango.executeScriptForWebhooks({
        payload: body,
        webhookType: 'webhookEvent',
        connectionIdentifierValue: nangoConnectionId,
        propName: 'connectionId'
    });

    return Ok({
        content: { status: 'success' },
        statusCode: 200,
        connectionIds: response?.connectionIds || [],
        toForward: body
    });
};

export default route;
