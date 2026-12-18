import type { InternalNango as Nango } from '../../credentials-verification-script.js';

export default async function execute(nango: Nango) {
    const { provider_config_key, connection_config } = nango.getConnection();
    const domain = typeof connection_config['domain'] === 'string' ? connection_config['domain'].trim() : '';
    // A 400 below counts as an accepted key, and a missing domain would also get a 400, so check it first.
    if (!domain) {
        throw new Error('Missing ShopMy brand domain');
    }

    // POST /v1/Partners/OrderReport (Fetch Order Report), a read-only report of the brand's orders, asking for one order.
    // The developer key is the only credential it takes; Nango adds the Authorization: Bearer header.
    // https://docs.shopmy.us/reference/fetch-order-report
    // A missing or invalid key gets 401 {"success": false, "error": "Unauthorized"}.
    // A 400 (request parameters rejected) or 429 (daily limit reached) means the key was accepted.
    // Other errors (outages, network errors, undocumented statuses) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'POST',
            endpoint: '/v1/Partners/OrderReport',
            providerConfigKey: provider_config_key,
            data: { domain, limit: 1 }
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401) {
            throw new Error('Invalid credentials');
        }
        if (status === 400 || status === 429) {
            return;
        }
        throw err;
    }
}

// The status decides, so the body (JSON or text) is not parsed
function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    return 'status' in err.response && typeof err.response.status === 'number' ? err.response.status : undefined;
}
