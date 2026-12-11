import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Ceramic has one endpoint, POST /search, and no account endpoint, so verification runs a search.
// A wrong or revoked key gets 401. A 402 has two causes: a valid key whose credits are exhausted, or no API key at all,
// which Cloudflare's payment gateway answers with an x402 challenge in a PAYMENT-REQUIRED header. Only the first proves the key.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // POST /search: https://docs.ceramic.ai/api-reference/search
    // 401 "Invalid api key"; 402 "Credits exhausted, or no API key sent": https://docs.ceramic.ai/api-reference/error-codes
    // The no-key 402 comes with a PAYMENT-REQUIRED header: https://docs.ceramic.ai/api/search/agentic-payments
    // Other errors (408, 429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'POST',
            endpoint: '/search',
            providerConfigKey: provider_config_key,
            data: { query: 'test' }
        });
    } catch (err) {
        const response = errorResponse(err);
        if (response?.status === 401) {
            throw new Error('Invalid credentials');
        }
        if (response?.status === 402) {
            // A payment challenge means the request reached the gateway without a usable key
            if (hasHeader(response.headers, 'payment-required')) {
                throw new Error('Invalid credentials');
            }
            return;
        }
        throw err;
    }
}

function errorResponse(err: unknown): { status: number | undefined; headers: unknown } | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    const response = err.response;
    return {
        status: 'status' in response && typeof response.status === 'number' ? response.status : undefined,
        headers: 'headers' in response ? response.headers : undefined
    };
}

// Axios response headers (a plain object or an AxiosHeaders instance) expose each header as a lower-case own key
function hasHeader(headers: unknown, name: string): boolean {
    if (typeof headers !== 'object' || headers === null) {
        return false;
    }
    return Object.keys(headers).some((key) => key.toLowerCase() === name);
}
