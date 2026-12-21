import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// The hosted MCP server (mcp.linkup.so) accepts an invalid key at initialize and tools/list, so the key is checked
// on the Linkup REST API, which takes the same key in the same Authorization: Bearer header.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v1/credits/balance (free, no credits spent); 200 for a valid key, 401 "Invalid or missing API key":
    // https://docs.linkup.so/pages/documentation/endpoints/account/balance
    // Other failures (429, 5xx, network errors, undocumented statuses) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            baseUrlOverride: 'https://api.linkup.so',
            endpoint: '/v1/credits/balance',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        if (errorStatus(err) === 401) {
            throw new Error('Invalid credentials');
        }
        throw err;
    }
}

function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    return 'status' in err.response && typeof err.response.status === 'number' ? err.response.status : undefined;
}
