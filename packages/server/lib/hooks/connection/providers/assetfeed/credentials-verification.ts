import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// AssetFeed has no account or identity endpoint, and every Market Data request costs a credit. A valid key whose
// credits are spent gets 429 credits_exhausted (free); an unknown or revoked key gets 401 invalid_api_key.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /api/v2/get_trending?limit=1 (1 credit, the cheapest read): https://assetfeed.com/docs/market-data
    // 429 credits_exhausted and 401: https://assetfeed.com/docs/market-data
    // Other errors (hourly 429 rate limit, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/api/v2/get_trending',
            params: { limit: '1' },
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401) {
            throw new Error('Invalid credentials');
        }
        if (status === 429 && errorCode(err) === 'credits_exhausted') {
            return;
        }
        throw err;
    }
}

function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    const response = err.response;
    return 'status' in response && typeof response.status === 'number' ? response.status : undefined;
}

// error.code from { "success": false, "error": { "code": "credits_exhausted", ... } }
function errorCode(err: unknown): string | undefined {
    const data = typeof err === 'object' && err !== null && 'response' in err ? (err.response as { data?: unknown } | null)?.data : undefined;
    let body: unknown = data;
    if (typeof data === 'string') {
        try {
            body = JSON.parse(data);
        } catch {
            return undefined;
        }
    }
    if (typeof body !== 'object' || body === null || !('error' in body)) {
        return undefined;
    }
    const error = body.error;
    return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
}
