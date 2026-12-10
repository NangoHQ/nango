import * as z from 'zod';

import { requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { getWorkOSClient } from '../../../../clients/workos.client.js';
import { analyticsSessionIdFromRequest } from '../../../../middleware/productTracking.middleware.js';
import { asyncWrapper } from '../../../../utils/asyncWrapper.js';
import { signupAcquisitionSchema } from '../../../../utils/signupAcquisition.js';
import { buildManagedAuthContinuation, managedAuthCallbackUrl, startManagedAuthLogin } from './auth.js';

import type { PostManagedSignup } from '@nangohq/types';

const validation = z
    .object({
        provider: z.enum(['GoogleOAuth']).optional(),
        organizationId: z
            .string()
            .regex(/^org_[A-Za-z0-9]{1,64}$/)
            .optional(),
        token: z.string().uuid().optional(),
        returnTo: z.string().max(1024).optional(),
        acquisition: signupAcquisitionSchema
    })
    .strict()
    .refine((body) => !body.provider !== !body.organizationId, { message: 'Pass either provider or organizationId' });

export const postManagedSignup = asyncWrapper<PostManagedSignup>(async (req, res) => {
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

    const nonce = await startManagedAuthLogin(
        req,
        buildManagedAuthContinuation({
            token: body.token,
            returnTo: body.returnTo,
            acquisition: body.acquisition,
            analyticsSessionId: analyticsSessionIdFromRequest(req)
        })
    );

    const workos = getWorkOSClient();
    const oAuthUrl = workos.userManagement.getAuthorizationUrl({
        clientId: process.env['WORKOS_CLIENT_ID'] || '',
        ...(body.organizationId ? { organizationId: body.organizationId } : { provider: 'GoogleOAuth' }),
        redirectUri: managedAuthCallbackUrl,
        state: nonce
    });

    res.send({ data: { url: oAuthUrl } });
});
