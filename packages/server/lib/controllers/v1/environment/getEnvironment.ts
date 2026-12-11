import db from '@nangohq/database';
import {
    accountService,
    connectionService,
    customerKeyService,
    environmentService,
    externalWebhookService,
    generateSlackConnectionId,
    getGlobalWebhookReceiveUrl,
    getWebsocketsPath
} from '@nangohq/shared';
import { isCloud, requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { principalCan } from '../../../authz/principal.js';
import { envs } from '../../../env.js';
import { environmentToApi } from '../../../formatters/environment.js';
import { planToApi } from '../../../formatters/plan.js';
import { webhooksToApi } from '../../../formatters/webhooks.js';
import { asyncWrapperWithEnvironment } from '../../../utils/asyncWrapper.js';

import type { GetEnvironment } from '@nangohq/types';

export const getEnvironment = asyncWrapperWithEnvironment<GetEnvironment>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req, { withEnv: true });
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const { environment, account, user, plan } = res.locals;

    if (!isCloud) {
        environment.websockets_path = getWebsocketsPath();

        if (process.env[`NANGO_PUBLIC_KEY_${environment.name.toUpperCase()}`]) {
            environment.public_key = process.env[`NANGO_PUBLIC_KEY_${environment.name.toUpperCase()}`] as string;
            environment.public_key_rotatable = false;
        }
    }

    environment.callback_url = await environmentService.getOauthCallbackUrl(environment.id);
    const webhookBaseUrl = getGlobalWebhookReceiveUrl();
    environment.webhook_receive_url = `${webhookBaseUrl}/${environment.uuid}`;

    let slack_notifications_channel = '';
    if (environment.slack_notifications) {
        const integrationId = envs.NANGO_SLACK_INTEGRATION_KEY;
        const env = 'prod';
        const info = await accountService.getAccountAndEnvironmentIdByUUID(envs.NANGO_ADMIN_UUID!, env);
        if (info) {
            const connectionConfig = await connectionService.getConnectionConfig({
                provider_config_key: integrationId,
                environment_id: info.environmentId,
                connection_id: generateSlackConnectionId(account.uuid, environment.id)
            });
            if (connectionConfig && connectionConfig['incoming_webhook.channel']) {
                slack_notifications_channel = connectionConfig['incoming_webhook.channel'];
            }
        }
    }

    const environmentVariables = await environmentService.getEnvironmentVariables(environment.id);
    // Variable values, the HMAC key, OTLP header values and the managed key are secrets: without the scope to read them, show them masked, as listApiKeys does.
    const canReadVariables = principalCan(res.locals, 'environment:variables:read');
    const canReadSecret = principalCan(res.locals, 'environment:settings:read_secret');
    if (!canReadSecret) {
        if (environment.hmac_key) {
            environment.hmac_key = `****${environment.hmac_key.slice(-4)}`;
        }
        if (environment.otlp_settings) {
            environment.otlp_settings = {
                ...environment.otlp_settings,
                headers: Object.fromEntries(Object.keys(environment.otlp_settings.headers ?? {}).map((name) => [name, '****']))
            };
        }
    }
    const managedSecretKey = !isCloud ? (process.env[`NANGO_SECRET_KEY_${environment.name.toUpperCase()}`] ?? null) : null;

    const webhookSettings = await externalWebhookService.get(environment.id);

    let webhookSigningKey: string | null = null;
    if (canReadSecret) {
        // The cache can hold a rotated-out key for up to 5 minutes, and the dashboard must show the current one.
        const signingKeyResult = await customerKeyService.getUncachedWebhookSigningKeyForEnv(db.knex, environment.id);
        if (signingKeyResult.isOk()) {
            webhookSigningKey = signingKeyResult.value;
        }
    }

    res.status(200).send({
        plan: plan ? planToApi(plan) : null,
        environmentAndAccount: {
            environment: environmentToApi(environment),
            env_variables:
                environmentVariables?.map((envVar) => {
                    return { name: envVar.name, value: canReadVariables ? envVar.value : '****' };
                }) || [],
            webhook_settings: webhooksToApi(
                webhookSettings || {
                    id: 0,
                    environment_id: 0,
                    created_at: new Date(),
                    updated_at: new Date(),
                    on_auth_creation: false,
                    on_auth_refresh_error: false,
                    on_sync_completion_always: false,
                    on_async_action_completion: false,
                    on_sync_error: false,
                    on_connection_deletion: false,
                    primary_url: null,
                    secondary_url: null
                }
            ),
            uuid: account.uuid,
            name: account.name,
            email: user.email,
            slack_notifications_channel,
            webhook_signing_key: webhookSigningKey,
            managed_secret_key: managedSecretKey && !canReadSecret ? `****${managedSecretKey.slice(-4)}` : managedSecretKey
        }
    });
});
