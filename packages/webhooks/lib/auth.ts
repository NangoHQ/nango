import { logContextGetter, OtlpSpan } from '@nangohq/logs';
import { metrics } from '@nangohq/utils';

import { deliver, resolveWebhookSettings, shouldSend } from './utils.js';

import type {
    AuthModeType,
    AuthOperationType,
    DBAPISecret,
    DBConnection,
    DBExternalWebhook,
    DBTeam,
    ErrorPayload,
    IntegrationConfig,
    InternalEndUser,
    NangoAuthWebhookBodyBase,
    NangoAuthWebhookBodyError,
    NangoAuthWebhookBodySuccess
} from '@nangohq/types';

const AUTH_OPERATION_TO_TYPE = {
    creation: 'auth_creation',
    override: 'auth_override',
    refresh: 'auth_refresh',
    deletion: 'auth_deletion'
} as const;

const AUTH_OPERATION_TO_LOG_ACTION = {
    creation: 'connection_create',
    override: 'connection_refresh',
    refresh: 'connection_refresh',
    deletion: 'connection_delete'
} as const;

type AuthConnection = DBConnection | (Pick<DBConnection, 'connection_id' | 'provider_config_key'> & Partial<Pick<DBConnection, 'webhook_url_override'>>); // Either a true connection or a fake one

export function buildAuthBody({
    connection,
    environment,
    auth_mode,
    operation,
    endUser,
    providerConfig
}: {
    connection: AuthConnection;
    environment: { name: string };
    auth_mode: AuthModeType | 'unknown';
    operation: AuthOperationType;
    endUser?: InternalEndUser | null | undefined;
    providerConfig?: IntegrationConfig | undefined;
}): NangoAuthWebhookBodyBase {
    return {
        from: 'nango',
        type: 'auth',
        connectionId: connection.connection_id,
        providerConfigKey: connection.provider_config_key,
        authMode: auth_mode,
        provider: providerConfig?.provider || 'unknown',
        environment: environment.name,
        operation,
        tags: 'tags' in connection ? (connection.tags ?? undefined) : undefined,
        endUser: endUser
            ? {
                  endUserId: endUser.endUserId,
                  endUserEmail: endUser.email,
                  organizationId: endUser.organization?.organizationId,
                  tags: endUser.tags || {}
              }
            : undefined
    };
}

/**
 * Where a successful auth webhook goes, as written in the `target` of a delivery row.
 * Empty when the settings of the environment say not to send it.
 */
export function getAuthDeliveryTargets({
    webhookSettings,
    webhookUrlOverride,
    operation
}: {
    webhookSettings: DBExternalWebhook;
    webhookUrlOverride: string | null | undefined;
    operation: keyof typeof AUTH_OPERATION_TO_TYPE;
}): string[] {
    const settings = resolveWebhookSettings(webhookSettings, webhookUrlOverride);
    if (!shouldSend({ success: true, type: AUTH_OPERATION_TO_TYPE[operation], webhookSettings: settings })) {
        return [];
    }
    const overridden = settings !== webhookSettings;
    return [...(settings.primary_url ? [overridden ? settings.primary_url : 'primary'] : []), ...(settings.secondary_url ? ['secondary'] : [])];
}

export async function sendAuth({
    connection,
    environment,
    secret,
    webhookSettings,
    auth_mode,
    success,
    endUser,
    error,
    operation,
    providerConfig,
    account
}: {
    connection: AuthConnection;
    environment: { id: number; name: string };
    secret: DBAPISecret['secret'];
    webhookSettings: DBExternalWebhook | null;
    auth_mode: AuthModeType | 'unknown';
    success: boolean;
    endUser?: InternalEndUser | null | undefined;
    error?: ErrorPayload;
    operation: AuthOperationType;
    providerConfig?: IntegrationConfig | undefined;
    account: DBTeam;
} & ({ success: true } | { success: false; error: ErrorPayload })): Promise<void> {
    if (!webhookSettings) {
        return;
    }

    const settings = resolveWebhookSettings(webhookSettings, 'webhook_url_override' in connection ? connection.webhook_url_override : null);

    if (operation === 'unknown') {
        return;
    }

    if (!shouldSend({ success, type: AUTH_OPERATION_TO_TYPE[operation], webhookSettings: settings })) {
        return;
    }

    let successBody = {} as NangoAuthWebhookBodySuccess;
    let errorBody = {} as NangoAuthWebhookBodyError;

    const body = buildAuthBody({ connection, environment, auth_mode, operation, endUser, providerConfig });

    if (success) {
        successBody = {
            ...body,
            success: true
        };
    } else {
        errorBody = {
            ...body,
            success: false,
            error
        };
    }

    const webhooks: { url: string; type: string }[] = [];
    if (settings.primary_url) {
        webhooks.push({ url: settings.primary_url, type: 'webhook url' });
    }
    if (settings.secondary_url) {
        webhooks.push({ url: settings.secondary_url, type: 'secondary webhook url' });
    }

    const action = AUTH_OPERATION_TO_LOG_ACTION[operation];
    const logCtx = await logContextGetter.create(
        { operation: { type: 'webhook', action } },
        {
            account,
            environment,
            ...(providerConfig ? { integration: { id: providerConfig.id!, name: providerConfig.unique_key, provider: providerConfig.provider } } : {}),
            ...('id' in connection ? { connection: { id: connection.id, name: connection.connection_id } } : {})
        }
    );
    logCtx.attachSpan(new OtlpSpan(logCtx.operation));

    const res = await deliver({
        webhooks,
        body: success ? successBody : errorBody,
        webhookType: 'auth',
        secret,
        logCtx
    });

    if (res.isErr()) {
        metrics.increment(metrics.Types.WEBHOOK_OUTGOING_FAILED, 1, { type: 'auth', operation, path: 'hook' });
        await logCtx.failed();
    } else {
        metrics.increment(metrics.Types.WEBHOOK_OUTGOING_SUCCESS, 1, { type: 'auth', operation, path: 'hook' });
        await logCtx.success();
    }
}
