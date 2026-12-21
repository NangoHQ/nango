import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Every Runpod /v2 operation requires a scope, so no endpoint accepts every valid key:
// GET /v2/account needs account:read, and a valid key without it gets 403. Only 401 proves the key is wrong.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v2/account (Get your account); its 401 (bearer token missing, malformed, expired or invalid)
    // and 403 (valid token without access to the resource) responses are documented on the same page
    // https://docs.runpod.io/api-reference-v2/account/get-your-account
    // Other errors (429, outages, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v2/account',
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

// The status decides, so the body (application/problem+json or text) is not parsed
function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    const response = err.response;
    return 'status' in response && typeof response.status === 'number' ? response.status : undefined;
}
