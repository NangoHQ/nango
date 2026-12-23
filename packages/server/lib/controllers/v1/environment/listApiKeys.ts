import db from '@nangohq/database';
import { customerKeyService } from '@nangohq/shared';
import { requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { principalCan } from '../../../authz/principal.js';
import { asyncWrapperWithEnvironment } from '../../../utils/asyncWrapper.js';

import type { ApiKeyScope, ListApiKeys } from '@nangohq/types';

export const listApiKeys = asyncWrapperWithEnvironment<ListApiKeys>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req, { withEnv: true });
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const { account, environment } = res.locals;

    const canReadSecret = principalCan(res.locals, 'environment:settings:read_secret');

    const keysResult = await customerKeyService.search(
        db.knex,
        { type: 'environment', environmentId: environment.id, accountId: account.id },
        { withSecrets: true }
    );
    if (keysResult.isErr()) {
        res.status(500).send({ error: { code: 'server_error', message: 'Failed to retrieve API keys' } });
        return;
    }

    if (canReadSecret) {
        req.audit = { ...req.audit, credentialsRead: { targets: keysResult.value.map((key) => ({ id: key.uuid, display: key.display_name })) } };
    }

    const data = keysResult.value.map((key) => {
        const secret = canReadSecret ? key.secret : `****${key.secret.slice(-4)}`;
        return {
            id: key.id,
            uuid: key.uuid,
            display_name: key.display_name,
            scopes: (key.scopes ?? []) as ApiKeyScope[],
            secret,
            last_used_at: key.last_used_at ? key.last_used_at.toISOString() : null,
            expires_at: key.expires_at ? key.expires_at.toISOString() : null,
            allowed_ips: key.allowed_ips,
            created_at: key.created_at.toISOString(),
            updated_at: key.updated_at.toISOString()
        };
    });

    res.status(200).send({ data });
});
