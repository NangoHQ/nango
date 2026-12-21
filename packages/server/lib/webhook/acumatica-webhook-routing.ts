import { NangoError } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import { NANGO_WEBHOOK_SECRET_HEADER, verifyNangoWebhookSecret } from './nango-webhook-secret.js';

import type { WebhookHandler } from './types.js';

// Acumatica does not sign push notifications. A webhook destination sends one custom header, which
// carries the Nango webhook secret of the connection that the nangoConnectionId query parameter names.
const route: WebhookHandler<Record<string, unknown>> = async (nango, headers, body, _rawBody, query) => {
    const connectionIdentifierValue = query?.['nangoConnectionId'];
    if (!connectionIdentifierValue) {
        return Err(new NangoError('webhook_missing_connection_id'));
    }

    // Checked before the connection is looked up, so the answer never depends on the connection.
    if (!headers[NANGO_WEBHOOK_SECRET_HEADER]) {
        return Err(new NangoError('webhook_missing_signature'));
    }

    // An unknown connection, one without a usable secret and a wrong secret all return the same error, so
    // the endpoint can't be used to check which connection ids exist.
    const connection = await nango.getConnectionForWebhook(connectionIdentifierValue);
    if (verifyNangoWebhookSecret({ secret: connection?.metadata?.['webhookSecret'], headers }).isErr()) {
        return Err(new NangoError('webhook_invalid_signature'));
    }

    // `Query` is the name of the generic inquiry or built-in definition that produced the notification.
    const response = await nango.executeScriptForWebhooks({
        payload: body,
        webhookType: 'Query',
        connectionIdentifierValue,
        propName: 'connectionId'
    });

    return Ok({
        content: { status: 'success' },
        statusCode: 200,
        connectionIds: response.connectionIds,
        toForward: body
    });
};

export default route;
