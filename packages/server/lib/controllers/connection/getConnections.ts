import * as z from 'zod';

import { getFlags } from '@nangohq/feature-flags';
import { connectionService, connectionTagsSchema } from '@nangohq/shared';
import { metrics, zodErrorToHTTP } from '@nangohq/utils';

import { connectionSimpleToPublicApi } from '../../formatters/connection.js';
import { asyncWrapperWithEnvironment } from '../../utils/asyncWrapper.js';
import { bodySchema } from '../connect/postSessions.js';

import type { GetPublicConnections } from '@nangohq/types';

const validationQuery = z
    .object({
        connectionId: z.string().min(1).max(255).optional(),
        search: z.string().min(1).max(255).optional(),
        endUserId: bodySchema.shape.end_user.shape.id.optional(),
        integrationId: z.string().min(1).optional(),
        endUserOrganizationId: bodySchema.shape.end_user.shape.id.optional(),
        tags: connectionTagsSchema.optional(),
        limit: z.coerce.number().min(1).max(2000).optional(),
        page: z.coerce.number().min(0).optional()
    })
    .strict();

export const getPublicConnections = asyncWrapperWithEnvironment<GetPublicConnections>(async (req, res) => {
    const queryParamValues = validationQuery.safeParse(req.query);
    if (!queryParamValues.success) {
        res.status(400).send({
            error: { code: 'invalid_query_params', errors: zodErrorToHTTP(queryParamValues.error) }
        });
        return;
    }

    const { account, environment } = res.locals;
    const queryParam = queryParamValues.data;

    if (queryParam.search) {
        if (!(await getFlags().isConnectionsSearchParamEnabled(account.uuid))) {
            res.status(400).send({
                error: { code: 'feature_disabled', message: 'The `search` query param is deprecated and no longer available for this account' }
            });
            return;
        }
        metrics.increment(metrics.Types.CONNECTIONS_SEARCH_PARAM_USED, 1, { accountId: account.id });
    }

    const connections = await connectionService.listConnections({
        accountId: account.id,
        environmentId: environment.id,
        connectionId: queryParam.connectionId,
        search: queryParam.search,
        endUserId: queryParam.endUserId,
        integrationIds: queryParam.integrationId ? queryParam.integrationId.split(',').map((id) => id.trim()) : undefined,
        endUserOrganizationId: queryParam.endUserOrganizationId,
        tags: queryParam.tags,
        page: queryParam.page,
        limit: queryParam.limit || 10_000 // 10_000 to avoid breaking changes. TODO: set to more reasonable default like 1000 in the future
    });

    res.status(200).send({
        connections: connections.map((data) => {
            return connectionSimpleToPublicApi({
                data: data.connection,
                activeLog: data.active_logs,
                provider: data.provider,
                endUser: data.end_user
            });
        })
    });
});
