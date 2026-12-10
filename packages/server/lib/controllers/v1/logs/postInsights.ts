import * as z from 'zod';

import { envs, modelInsights } from '@nangohq/logs';
import { requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { asyncWrapperWithEnvironment } from '../../../utils/asyncWrapper.js';

import type { PostInsights } from '@nangohq/types';

const validation = z
    .object({
        type: z.enum(['sync:run', 'action', 'tool', 'proxy', 'webhook:incoming', 'webhook:forward', 'auth:create_connection'])
    })
    .strict();

export const postInsights = asyncWrapperWithEnvironment<PostInsights>(async (req, res) => {
    if (!envs.NANGO_LOGS_ENABLED) {
        res.status(404).send({ error: { code: 'feature_disabled' } });
        return;
    }

    const emptyQuery = requireEmptyQuery(req, { withEnv: true });
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const val = validation.safeParse(req.body);
    if (!val.success) {
        res.status(400).send({
            error: { code: 'invalid_body', errors: zodErrorToHTTP(val.error) }
        });
        return;
    }

    const env = res.locals['environment'];
    const body: PostInsights['Body'] = val.data;
    const insights = await modelInsights.retrieveInsights({
        accountId: env.account_id,
        environmentId: env.id,
        types: body.type === 'tool' ? ['tool', 'action'] : [body.type]
    });

    res.status(200).send({
        data: {
            histogram: insights.items
        }
    });
});
