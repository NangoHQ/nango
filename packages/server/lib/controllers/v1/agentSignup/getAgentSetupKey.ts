import db from '@nangohq/database';
import { agentSignupService, customerKeyService } from '@nangohq/shared';
import { report, requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { asyncWrapperWithEnvironment } from '../../../utils/asyncWrapper.js';

import type { GetAgentSetupKey } from '@nangohq/types';

// Sends no secret, so unlike the API key list it is not a credentials read.
export const getAgentSetupKey = asyncWrapperWithEnvironment<GetAgentSetupKey>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req, { withEnv: true });
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const { account, environment } = res.locals;

    const signup = await agentSignupService.getClaimedAgentSignupForAccount(db.knex, account.id);
    if (!signup?.customer_key_id) {
        res.status(200).send({ data: null });
        return;
    }

    const keys = await customerKeyService.search(db.knex, {
        type: 'environment',
        environmentId: environment.id,
        accountId: account.id,
        keyId: signup.customer_key_id
    });
    if (keys.isErr()) {
        report(keys.error, { accountId: account.id, environmentId: environment.id, keyId: signup.customer_key_id });
        res.status(500).send({ error: { code: 'server_error', message: 'Failed to retrieve the agent setup key' } });
        return;
    }

    const key = keys.value[0];
    if (!key?.expires_at || key.expires_at <= new Date()) {
        res.status(200).send({ data: null });
        return;
    }

    res.status(200).send({
        data: {
            id: key.id,
            uuid: key.uuid,
            display_name: key.display_name,
            agent_name: signup.agent_name,
            expires_at: key.expires_at.toISOString()
        }
    });
});
