import * as z from 'zod';

import db from '@nangohq/database';
import { CustomerKeyError, customerKeyService, productTracking } from '@nangohq/shared';
import { report, zodErrorToHTTP } from '@nangohq/utils';

import { asyncWrapperWithEnvironment } from '../../../utils/asyncWrapper.js';
import { apiKeyAllowedIpsDisabledError, apiKeyAllowedIpsSchema, canSetApiKeyAllowedIps } from '../../shared/environments/apiKeyAllowedIps.js';
import { apiKeyScopeSchema, renameDeprecatedScopes } from '../../shared/environments/apiKeyScopes.js';

import type { PatchApiKey } from '@nangohq/types';

const validationParams = z.object({
    keyId: z.coerce.number().int().positive()
});

const validationBody = z
    .object({
        scopes: z.array(apiKeyScopeSchema).min(1).optional(),
        display_name: z.string().min(1).max(255).optional(),
        allowed_ips: apiKeyAllowedIpsSchema.optional()
    })
    .refine((data) => data.scopes || data.display_name || data.allowed_ips, { message: 'At least one of scopes, display_name or allowed_ips is required' });

export const patchApiKey = asyncWrapperWithEnvironment<PatchApiKey>(async (req, res) => {
    const valParams = validationParams.safeParse(req.params);
    if (!valParams.success) {
        res.status(400).send({ error: { code: 'invalid_body', errors: zodErrorToHTTP(valParams.error) } });
        return;
    }

    const { keyId } = valParams.data;
    const { environment, account } = res.locals;

    const parsed = validationBody.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).send({ error: { code: 'invalid_body', errors: zodErrorToHTTP(parsed.error) } });
        return;
    }

    if (!canSetApiKeyAllowedIps(parsed.data.allowed_ips, res.locals.plan)) {
        res.status(403).send({ error: apiKeyAllowedIpsDisabledError });
        return;
    }

    if (parsed.data.display_name) {
        const result = await customerKeyService.renameApiKey(db.knex, keyId, parsed.data.display_name, environment.id, account.id);
        if (result.isErr()) {
            if (result.error instanceof CustomerKeyError && result.error.code === 'duplicate_api_key') {
                res.status(409).send({ error: { code: 'conflict', message: 'A key with this name already exists' } });
            } else if (result.error instanceof CustomerKeyError && result.error.code === 'no_such_api_secret') {
                res.status(404).send({ error: { code: 'not_found', message: 'API key not found' } });
            } else {
                report(result.error);
                res.status(500).send({ error: { code: 'server_error', message: 'Failed to rename API key' } });
            }
            return;
        }
    }

    if (parsed.data.scopes || parsed.data.allowed_ips) {
        const result = await customerKeyService.updateApiKey(
            db.knex,
            keyId,
            { scopes: parsed.data.scopes && renameDeprecatedScopes(parsed.data.scopes, account.id), allowed_ips: parsed.data.allowed_ips },
            environment.id
        );
        if (result.isErr()) {
            if (result.error instanceof CustomerKeyError && result.error.code === 'no_such_api_secret') {
                res.status(404).send({ error: { code: 'not_found', message: 'API key not found' } });
            } else {
                report(result.error);
                res.status(500).send({ error: { code: 'server_error', message: 'Failed to update API key' } });
            }
            return;
        }
    }

    productTracking.track({ name: 'environments:environment_update', eventProperties: { section: 'api_keys' } });
    res.status(200).send({ success: true });
});
