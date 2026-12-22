import * as z from 'zod';

import { productTracking } from '@nangohq/shared';
import { requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { asyncWrapperWithEnvironment } from '../../../utils/asyncWrapper.js';
import { apiKeyAllowedIpsDisabledError, apiKeyAllowedIpsSchema, canSetApiKeyAllowedIps } from '../../shared/environments/apiKeyAllowedIps.js';
import { apiKeyExpiresAtSchema } from '../../shared/environments/apiKeyExpiresAt.js';
import { apiKeyScopeSchema, renameDeprecatedScopes } from '../../shared/environments/apiKeyScopes.js';
import { handleCreateApiKey } from '../../shared/environments/postApiKey.js';

import type { CreateApiKey } from '@nangohq/types';

const validationBody = z
    .object({
        display_name: z.string().min(1).max(255),
        scopes: z.array(apiKeyScopeSchema).nonempty('At least one scope is required when scopes are provided').optional(),
        allowed_ips: apiKeyAllowedIpsSchema.optional(),
        expires_at: apiKeyExpiresAtSchema.optional()
    })
    .strict();

export const createApiKey = asyncWrapperWithEnvironment<CreateApiKey>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req, { withEnv: true });
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const valBody = validationBody.safeParse(req.body);
    if (!valBody.success) {
        res.status(400).send({ error: { code: 'invalid_body', errors: zodErrorToHTTP(valBody.error) } });
        return;
    }

    const { environment, account } = res.locals;
    const { display_name: displayName, scopes, allowed_ips: allowedIps, expires_at: expiresAt } = valBody.data;

    if (!canSetApiKeyAllowedIps(allowedIps, res.locals.plan)) {
        res.status(403).send({ error: apiKeyAllowedIpsDisabledError });
        return;
    }

    const created = await handleCreateApiKey({
        res,
        accountId: account.id,
        environmentId: environment.id,
        displayName,
        scopes: scopes && renameDeprecatedScopes(scopes, account.id),
        allowedIps,
        expiresAt
    });
    if (created) {
        productTracking.track({ name: 'environments:environment_update', eventProperties: { section: 'api_keys' } });
    }
});
