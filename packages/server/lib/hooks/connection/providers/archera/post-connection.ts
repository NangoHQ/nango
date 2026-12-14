import axios from 'axios';

import { getLogger } from '@nangohq/utils';

import type { InternalNango as Nango } from '../../internal-nango.js';
import type { ArcheraOrg } from './types.js';

const logger = getLogger('post-connection:archera');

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
        .catch((err: unknown) => {
            logger.warning('Archera organization discovery failed; orgId left unset, enter it in the connection config', {
                connectionId: connection.connection_id,
                providerConfigKey: connection.provider_config_key,
                error: err instanceof Error ? { message: err.message } : { message: String(err) }
            });
            return undefined;
        });

    if (!response || axios.isAxiosError(response) || !Array.isArray(response.data)) {
        return;
    }

    const orgId = response.data[0]?.org_id;

    if (!orgId) {
        logger.warning('Archera returned no organization for this key; orgId left unset, enter it in the connection config', {
            connectionId: connection.connection_id,
            providerConfigKey: connection.provider_config_key
        });
        return;
    }

    await nango.updateConnectionConfig({ orgId });
}
