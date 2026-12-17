import * as z from 'zod';

import { getFlags } from '@nangohq/feature-flags';
import { logContextGetter } from '@nangohq/logs';
import { connectionService, productTracking, pubsub } from '@nangohq/shared';
import { zodErrorToHTTP } from '@nangohq/utils';

import { connectionIdSchema, envSchema, providerConfigKeySchema } from '../../../../helpers/validation.js';
import { preConnectionDeletion } from '../../../../hooks/connection/on/pre-connection-deletion.js';
import { connectionDeleted, writeConnectionDeletedWebhook } from '../../../../hooks/hooks.js';
import { slackService } from '../../../../services/slack.js';
import { asyncWrapperWithEnvironment } from '../../../../utils/asyncWrapper.js';
import { getOrchestrator } from '../../../../utils/utils.js';

import type { DeleteConnection } from '@nangohq/types';

const validationQuery = z
    .object({
        provider_config_key: providerConfigKeySchema,
        env: envSchema
    })
    .strict();
const validationParams = z
    .object({
        connectionId: connectionIdSchema
    })
    .strict();

const orchestrator = getOrchestrator();

export const deleteConnection = asyncWrapperWithEnvironment<DeleteConnection>(async (req, res) => {
    const valParams = validationParams.safeParse(req.params);
    if (!valParams.success) {
        res.status(400).send({ error: { code: 'invalid_uri_params', errors: zodErrorToHTTP(valParams.error) } });
        return;
    }

    const valQuery = validationQuery.safeParse(req.query);
    if (!valQuery.success) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(valQuery.error) } });
        return;
    }

    const { environment, account: team } = res.locals;
    const params: DeleteConnection['Params'] = valParams.data;
    const query: DeleteConnection['Querystring'] = valQuery.data;

    const { success, response: connection } = await connectionService.getConnection(params.connectionId, query.provider_config_key, environment.id);
    if (!success || !connection) {
        res.status(400).send({ error: { code: 'unknown_connection' } });
        return;
    }

    const preDeletionHook = () =>
        preConnectionDeletion({
            team,
            environment,
            connection,
            logContextGetter
        });
    const atLeastOnce = await getFlags().isAtLeastOnceWebhooksEnabled(team.uuid);
    const deleted = await connectionService.deleteConnection({
        connection,
        providerConfigKey: query.provider_config_key,
        environmentId: environment.id,
        slackService,
        orchestrator,
        preDeletionHook,
        onDeleted: atLeastOnce ? (trx, { deletedAt }) => writeConnectionDeletedWebhook(trx, { connection, environment, account: team, deletedAt }) : undefined
    });

    if (deleted > 0) {
        productTracking.track({ name: 'connections:connection_delete' });
        if (!atLeastOnce) {
            void connectionDeleted({
                connection,
                environment,
                account: team,
                providerConfigKey: query.provider_config_key
            });
        }
    }

    void pubsub.publisher.publish({
        subject: 'usage',
        type: 'usage.connections',
        payload: {
            value: -1,
            properties: {
                accountId: team.id,
                environmentId: connection.environment_id,
                environmentName: environment.name,
                integrationId: query.provider_config_key,
                connectionId: connection.connection_id
            }
        }
    });

    res.status(200).send({ success: deleted > 0 });
});
