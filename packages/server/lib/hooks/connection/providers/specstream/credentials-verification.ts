import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// GET /v1/me reads the calling key's spend state. A key without the scope it needs, or with a spending limit of 0,
// gets 403 but is still a valid key; an unknown, expired or revoked key gets 401. Only a 401 proves the key is wrong.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v1/me (starts no work, costs nothing): https://api.specstream.ai/openapi.json
    // 401 and 403: https://api.specstream.ai/auth.md#errors
    // Other errors (503 with Retry-After, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v1/me',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401) {
            throw new Error('Invalid credentials');
        }
        if (status === 403) {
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
