import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Ceramic has one endpoint, POST /search, and no account endpoint, so verification runs a search.
// A valid key whose credits are exhausted gets 402, a wrong or revoked key gets 401; a 402 still proves the key is valid.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // POST /search: https://docs.ceramic.ai/api-reference/search
    // 401 "Invalid api key" and 402 "Credits exhausted": https://docs.ceramic.ai/api-reference/error-codes
    // Other errors (408, 429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'POST',
            endpoint: '/search',
            providerConfigKey: provider_config_key,
            data: { query: 'test' }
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
