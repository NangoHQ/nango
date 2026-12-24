import db from '@nangohq/database';
import { logContextGetter } from '@nangohq/logs';
import {
    accountService,
    configService,
    ConnectionCreationCappedError,
    connectionService,
    errorManager,
    getProvider,
    githubAppClient,
    syncEndUserToConnection
} from '@nangohq/shared';
import { basePublicUrl, report, stringifyError } from '@nangohq/utils';

import publisher from '../clients/publisher.client.js';
import { noteConnectionUpsert, oauthAuthType } from '../hooks/auditConnection.js';
import {
    connectionCreated as connectionCreatedHook,
    connectionCreationFailed as connectionCreationFailedHook,
    prepareConnectionCreatedWebhook
} from '../hooks/hooks.js';
import { getConnectSession } from '../services/connectSession.service.js';
import oAuthSessionService from '../services/oauth-session.service.js';
import { resolveConnectionConfig, resolveOutboundWebhookUrlOverride } from '../utils/auth.js';
import { missesInterpolationParam } from '../utils/utils.js';
import * as WSErrBuilder from '../utils/web-socket-error.js';

import type { ConnectSessionAndEndUser } from '../services/connectSession.service.js';
import type { ConnectionConfig, ProviderGithubApp } from '@nangohq/types';
import type { NextFunction, Request, Response } from 'express';

class AppAuthController {
    async connect(req: Request, res: Response<any, any>, _next: NextFunction) {
        const installation_id = req.query['installation_id'] as string | undefined;
        const state = req.query['state'] as string;
        const action = req.query['setup_action'] as string;

        // this is an instance where an organization approved an install
        // reconcile the installation id using the webhook
        if ((action === 'install' && !state) || (action === 'update' && !state)) {
            res.redirect(basePublicUrl);
            return;
        }

        if (!state) {
            res.sendStatus(400);
            return;
        }

        const session = await oAuthSessionService.findById(state);

        if (!session) {
            res.sendStatus(404);
            return;
        } else {
            await oAuthSessionService.delete(session.id);
        }

        const accountContext = await accountService.getAccountContext({ environmentId: session.environmentId });

        if (!accountContext) {
            res.sendStatus(404);
            return;
        }

        const { environment, account } = accountContext;

        const { providerConfigKey, connectionId: receivedConnectionId, webSocketClientId: wsClientId } = session;
        const logCtx = logContextGetter.get({ id: session.activityLogId, accountId: account.id });
        // Hoisted so the failure hook in the catch can also honor a per-connection webhook URL override.
        let resolvedConnectionConfig: ConnectionConfig = {};
        let resolvedWebhookUrlOverride: string | null = null;

        try {
            if (!providerConfigKey) {
                errorManager.errRes(res, 'missing_connection');
                return;
            }

            const connectionId = receivedConnectionId || connectionService.generateConnectionId();

            const config = await configService.getProviderConfig(providerConfigKey, environment.id);

            if (config == null) {
                void logCtx.error('Error during API Key auth: config not found');
                await logCtx.failed();

                errorManager.errRes(res, 'unknown_provider_config');

                return;
            }

            await logCtx.enrichOperation({ integrationId: config.id!, integrationName: config.unique_key, providerName: config.provider });

            const provider = getProvider(config.provider);
            if (!provider) {
                void logCtx.error('Unknown provider');
                await logCtx.failed();
                res.status(404).send({ error: { code: 'unknown_provider_template' } });
                return;
            }

            const tokenUrl = typeof provider.token_url === 'string' ? provider.token_url : (provider.token_url?.['APP'] as string);

            if (provider.auth_mode !== 'APP') {
                void logCtx.error('Provider does not support app creation', { provider: config.provider });
                await logCtx.failed();

                errorManager.errRes(res, 'invalid_auth_mode');

                return;
            }

            if (action === 'request') {
                void logCtx.error('App types do not support the request flow. Please use the github-app-oauth provider for the request flow.', {
                    provider: config.provider,
                    url: req.originalUrl
                });
                await logCtx.failed();

                errorManager.errRes(res, 'wrong_auth_mode');

                return;
            }

            const connectionConfig: Record<string, string | undefined> = {
                installation_id,
                app_id: config.oauth_client_id
            };

            if (missesInterpolationParam(tokenUrl, connectionConfig)) {
                const error = WSErrBuilder.InvalidConnectionConfig(tokenUrl, JSON.stringify(connectionConfig));
                void logCtx.error(error.message, { connectionConfig, url: req.originalUrl });
                await logCtx.failed();

                await publisher.notifyErr(res, wsClientId, providerConfigKey, connectionId, error);
                return;
            }

            if (!installation_id) {
                await logCtx.failed();
                res.sendStatus(400);
                return;
            }

            const credentialsRes = await githubAppClient.createCredentials({ provider: provider as ProviderGithubApp, integration: config, connectionConfig });
            if (credentialsRes.isErr()) {
                report(credentialsRes.error);
                void logCtx.error('Error during Github App credentials creation', { error: credentialsRes.error });
                await logCtx.failed();
                await publisher.notifyErr(res, wsClientId, providerConfigKey, connectionId, credentialsRes.error);
                return;
            }

            const { value: parsedRawCredentials } = credentialsRes;
            const { jwtToken } = parsedRawCredentials;
            if (jwtToken) {
                connectionConfig['jwtToken'] = jwtToken;
            }

            let connectSession: ConnectSessionAndEndUser | undefined;
            if (session.connectSessionId) {
                const connectSessionRes = await getConnectSession(db.knex, {
                    id: session.connectSessionId,
                    accountId: account.id,
                    environmentId: environment.id
                });
                if (connectSessionRes.isErr()) {
                    void logCtx.error('Failed to get session');
                    await logCtx.failed();
                    await publisher.notifyErr(res, wsClientId, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to get session'));
                    return;
                }
                connectSession = connectSessionRes.value;
            }

            const tags = connectSession?.connectSession.tags;

            // Apply the connect session's connection_config defaults and webhook URL override.
            // Done after credential creation so it can't interfere with the GitHub App JWT generation above.
            resolvedConnectionConfig = resolveConnectionConfig({ params: undefined, connectSession: connectSession?.connectSession, providerConfigKey });
            resolvedWebhookUrlOverride = resolveOutboundWebhookUrlOverride({ connectSession: connectSession?.connectSession });
            Object.assign(connectionConfig, resolvedConnectionConfig);

            const queueCreatedWebhook = await prepareConnectionCreatedWebhook({
                account,
                environment,
                providerConfig: config,
                auth_mode: 'APP',
                endUser: connectSession?.connectSession.endUser ?? undefined
            });
            const upsertParams: Parameters<typeof connectionService.upsertConnection>[1] = {
                connectionId,
                providerConfigKey,
                parsedRawCredentials,
                connectionConfig,
                webhookUrlOverride: resolvedWebhookUrlOverride,
                environmentId: environment.id,
                tags
            };
            const [updatedConnection] = await db.knex.transaction(async (trx) => {
                const upserted = await connectionService.upsertConnection(trx, upsertParams);
                await queueCreatedWebhook?.(trx, upserted);
                return upserted;
            });
            if (!updatedConnection) {
                void logCtx.error('Failed to create connection');
                await logCtx.failed();
                await publisher.notifyErr(res, wsClientId, providerConfigKey, connectionId, WSErrBuilder.UnknownError('failed to create connection'));
                return;
            }

            if (connectSession) {
                await syncEndUserToConnection(db.knex, {
                    connectSession: connectSession.connectSession,
                    connection: updatedConnection.connection,
                    account,
                    environment
                });
            }

            await logCtx.enrichOperation({ connectionId: updatedConnection.connection.id, connectionName: updatedConnection.connection.connection_id });
            noteConnectionUpsert(req, {
                operation: updatedConnection.operation,
                connectionId: updatedConnection.connection.connection_id,
                providerConfigKey: updatedConnection.connection.provider_config_key,
                account: { id: account.id, uuid: account.uuid },
                environment: { uuid: environment.uuid, name: environment.name },
                endUser: connectSession?.connectSession.endUser ?? undefined,
                authType: oauthAuthType(session)
            });

            void connectionCreatedHook(
                {
                    connection: updatedConnection.connection,
                    environment,
                    account,
                    auth_mode: 'APP',
                    operation: updatedConnection.operation,
                    endUser: connectSession?.connectSession.endUser ?? undefined
                },
                account,
                config,
                logContextGetter,
                { webhookQueued: Boolean(queueCreatedWebhook) }
            );

            void logCtx.info('App connection was successful and credentials were saved');
            await logCtx.success();

            await publisher.notifySuccess({
                res,
                wsClientId,
                providerConfigKey,
                connectionId
            });
            return;
        } catch (err) {
            if (err instanceof ConnectionCreationCappedError) {
                void logCtx.error(err.message);
                await logCtx.failed();
                void connectionCreationFailedHook(
                    {
                        connection: {
                            connection_id: receivedConnectionId,
                            provider_config_key: providerConfigKey,
                            webhook_url_override: resolvedWebhookUrlOverride
                        },
                        environment,
                        account,
                        auth_mode: 'APP',
                        error: {
                            type: 'resource_capped',
                            description: err.message
                        },
                        operation: 'unknown'
                    },
                    account
                );
                return publisher.notifyErr(res, wsClientId, providerConfigKey, receivedConnectionId, WSErrBuilder.ResourceCapped(err.message));
            }

            const prettyError = stringifyError(err, { pretty: true });

            const error = WSErrBuilder.UnknownError();
            const content = error.message + '\n' + prettyError;

            void logCtx.error(error.message, { error: err, url: req.originalUrl });
            await logCtx.failed();

            void connectionCreationFailedHook(
                {
                    connection: {
                        connection_id: receivedConnectionId,
                        provider_config_key: providerConfigKey,
                        webhook_url_override: resolvedWebhookUrlOverride
                    },
                    environment,
                    account,
                    auth_mode: 'APP',
                    error: {
                        type: 'unknown',
                        description: content
                    },
                    operation: 'unknown'
                },
                account
            );

            return publisher.notifyErr(res, wsClientId, providerConfigKey, receivedConnectionId, WSErrBuilder.UnknownError(prettyError));
        }
    }
}

export default new AppAuthController();
