import db from '@nangohq/database';
import { getFlags } from '@nangohq/feature-flags';
import { accountGroupProperties, environmentService } from '@nangohq/shared';
import { baseUrl, NANGO_VERSION, requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { envs } from '../../../env.js';
import * as agentGettingStartedService from '../../../services/agentGettingStarted.service.js';
import { getAgentPlaygroundAvailability } from '../../../services/agentPlayground/availability.js';
import { asyncWrapper } from '../../../utils/asyncWrapper.js';
import { canViewAuditTrail } from '../../../utils/auditTrail.js';
import { getCustomCodeAvailability } from '../../../utils/customCode.js';
import { getEnvironmentRolesAvailability } from '../../../utils/rbac.js';
import { getApiKeyIpAllowlistAvailability } from '../../shared/environments/apiKeyAllowedIps.js';

import type { GetMeta } from '@nangohq/types';

export const getMeta = asyncWrapper<GetMeta>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req);
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const { user: sessionUser, account, plan } = res.locals;

    const environments = await environmentService.getEnvironmentsByAccountId(sessionUser.account_id);
    if (environments.isErr()) {
        res.status(500).send({ error: { code: 'server_error', message: 'Failed to retrieve environments' } });
        return;
    }
    res.status(200).send({
        data: {
            environments: environments.value.map((env) => {
                return { id: env.id, account_id: sessionUser.account_id, name: env.name, is_production: env.is_production };
            }),
            version: NANGO_VERSION,
            baseUrl,
            debugMode: req.session.debugMode === true,
            gettingStartedDismissed: await agentGettingStartedService.isDismissed(db.knex, account.id),
            auditTrail: await canViewAuditTrail(req, plan),
            toolsCatalog: await getFlags().hasCatalogTools(account.uuid),
            accountGroup: accountGroupProperties(account, plan),
            agentPlayground: await getAgentPlaygroundAvailability(account.uuid),
            environmentRoles: await getEnvironmentRolesAvailability(account),
            apiKeyIpAllowlist: getApiKeyIpAllowlistAvailability(plan),
            proxyBaseUrlOverride: envs.NANGO_PROXY_BASE_URL_OVERRIDE_ENABLED ? 'enabled' : 'disabled_by_instance',
            customCode: getCustomCodeAvailability(plan),
            hasBaa: account.has_baa
        }
    });
});
