import * as z from 'zod';

import db from '@nangohq/database';
import { agentSignupService, productTracking } from '@nangohq/shared';
import { basePublicUrl, metrics, report, requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { asyncWrapper } from '../../utils/asyncWrapper.js';

import type { PostAgentSignup } from '@nangohq/types';

const validationBody = z
    .object({
        agent_name: z
            .string()
            .min(1)
            .max(64)
            .regex(/^[a-zA-Z0-9 ._-]+$/, 'agent_name must contain only letters, digits, spaces, dots, underscores, and hyphens')
            .optional()
    })
    .strict();

const instructions = [
    "1. Save api_key.secret in the project's .env as NANGO_SECRET_KEY_DEV. Never print it or paste it in chat.",
    '2. Give the user claim.url to claim the account. Share it only with the user. The claim link and this key stop working at claim.expires_at, whether or not the account is claimed. If they need help from Nango support, they can give account.uuid.',
    '3. To set the webhook URL, call PATCH /environments/{environment.uuid}.',
    '4. Next steps: https://nango.dev/docs/getting-started/quickstart.md',
    '5. This key only works in the dev environment. Before production, the user claims the account and creates their own keys.'
].join('\n');

export const postAgentSignup = asyncWrapper<PostAgentSignup>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req);
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const valBody = validationBody.safeParse(req.body ?? {});
    if (!valBody.success) {
        res.status(400).send({ error: { code: 'invalid_body', errors: zodErrorToHTTP(valBody.error) } });
        return;
    }

    const agentName = valBody.data.agent_name;
    const created = await agentSignupService.createAgentSignup(db.knex, { agentName: agentName ?? null });
    if (created.isErr()) {
        report(created.error);
        res.status(500).send({ error: { code: 'server_error', message: 'Failed to create the account' } });
        return;
    }

    const { account, environment, apiKey, signup, claimToken } = created.value;
    metrics.increment(metrics.Types.AGENT_SIGNUP_CREATED);
    productTracking.track({ name: 'auth:agent_signup_create', team: account, eventProperties: agentName ? { agent_name: agentName } : {} });

    const expiresAt = signup.expires_at.toISOString();
    res.status(200).send({
        data: {
            account: { uuid: account.uuid },
            environment: { name: environment.name, uuid: environment.uuid },
            api_key: { secret: apiKey.secret, expires_at: expiresAt },
            claim: { url: `${basePublicUrl}/claim/${claimToken}`, expires_at: expiresAt },
            instructions
        }
    });
});
