import axios from 'axios';

import type { InternalNango as Nango } from '../../internal-nango.js';
import type { ArcheraOrg } from './types.js';

export default async function execute(nango: Nango) {
    const connection = await nango.getConnection();

    // nango.proxy throws on HTTP and network errors; the organization ID is a convenience,
    // so a failure must not fail the connection.
    const response = await nango
        .proxy<ArcheraOrg[]>({
            method: 'GET',
            // https://docs.archera.ai/api-reference/public-api/orgs
            endpoint: '/v1/orgs',
            providerConfigKey: connection.provider_config_key
        })
        .catch(() => undefined);

    if (!response || axios.isAxiosError(response) || !Array.isArray(response.data)) {
        return;
    }

    const orgId = response.data[0]?.org_id;

    if (!orgId) {
        return;
    }

    await nango.updateConnectionConfig({ orgId });
}
