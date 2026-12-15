import * as z from 'zod';

import { requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { analyticsSessionIdFromRequest } from '../../../../middleware/productTracking.middleware.js';
import { asyncWrapper } from '../../../../utils/asyncWrapper.js';
import { signupAcquisitionSchema } from '../../../../utils/signupAcquisition.js';
import { getManagedAuthorizationUrl } from './auth.js';

import type { PostManagedSignup } from '@nangohq/types';

const validation = z
    .object({
        provider: z.enum(['GoogleOAuth']),
        token: z.string().uuid().optional(),
        returnTo: z.string().max(1024).optional(),
        acquisition: signupAcquisitionSchema
    })
    .strict();

export const postManagedSignup = asyncWrapper<PostManagedSignup>((req, res) => {
    const emptyQuery = requireEmptyQuery(req);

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

    const body: PostManagedSignup['Body'] = val.data;

    const oAuthUrl = getManagedAuthorizationUrl(body.provider, {
        token: body.token,
        returnTo: body.returnTo,
        acquisition: body.acquisition,
        analyticsSessionId: analyticsSessionIdFromRequest(req)
    });

    res.send({ data: { url: oAuthUrl } });
});
