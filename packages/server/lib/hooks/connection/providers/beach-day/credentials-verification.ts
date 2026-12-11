import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Beach Day API has no account endpoint and every authenticated REST endpoint costs credits.
// A valid key on an account with 0 credits gets 402, a wrong or revoked key gets 401; a 402 still proves the key is valid.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v1/beaches (1 credit, the cheapest authenticated read): https://beachdayapi.com/en/docs/#beaches-list
    // 401 {"detail": "Invalid API key"} and 402 {"error": "insufficient_credits"}: https://beachdayapi.com/en/docs/#errors
    // The trailing slash avoids the 301 redirect from /v1/beaches to /v1/beaches/.
    // Other errors (429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v1/beaches/',
            params: { limit: '1' },
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401) {
            throw new Error('Invalid credentials');
        }
        if (status === 402) {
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
    const response = err.response;
    return 'status' in response && typeof response.status === 'number' ? response.status : undefined;
}
