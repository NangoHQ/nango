import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// The Zyte API key only works on POST /v1/extract, and every successful extraction downloads a URL and is billed.
// An empty request body asks for nothing to be downloaded: a valid key gets a 400 or 422 request error, a wrong key a 401.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // POST /v1/extract (operationId extract) with an empty body, so no url is downloaded
    // https://docs.zyte.com/zyte-api/usage/reference.html#operation/extract
    // Invalid keys: 401 /auth/key-not-found (unknown key) or /auth/not-valid (missing or malformed key).
    // 400 /request/invalid and 422 /request/unprocessable mean the key was accepted; 403 /auth/account-suspended is a valid key on a suspended account
    // https://docs.zyte.com/zyte-api/usage/errors.html
    try {
        await nango.proxy({
            method: 'POST',
            endpoint: '/v1/extract',
            providerConfigKey: provider_config_key,
            data: {}
        });
    } catch (err) {
        const { status, type } = errorDetails(err);
        if (status === 401) {
            throw new Error('Invalid credentials');
        }
        if (status === 400 || status === 422) {
            return;
        }
        if (status === 403 && type === '/auth/account-suspended') {
            return;
        }
        // rate limits, outages and network errors are not proof the key is wrong
        throw err;
    }
}

function errorDetails(err: unknown): { status: number | undefined; type: string | undefined } {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return { status: undefined, type: undefined };
    }
    const response = err.response;
    const status = 'status' in response && typeof response.status === 'number' ? response.status : undefined;

    let data: unknown = 'data' in response ? response.data : undefined;
    // errors are sent as application/problem+json, so the body may not have been parsed
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return { status, type: undefined };
        }
    }

    const type = typeof data === 'object' && data !== null && 'type' in data && typeof data.type === 'string' ? data.type : undefined;
    return { status, type };
}
