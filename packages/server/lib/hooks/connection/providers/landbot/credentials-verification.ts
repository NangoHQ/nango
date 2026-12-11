import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Landbot has no current-user endpoint. GET /channels/ is the docs' first call, but an agent token whose role cannot read
// channels may get 403. A wrong token gets 401 "Invalid token."; a 403 still proves the token is valid.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v1/channels/: https://dev.landbot.io/api-reference/platform/tag/channels/get/channels
    // Agent tokens and roles: https://dev.landbot.io/guides/authentication
    // Live check 2026-12-11: a valid token gets 200, a wrong token gets 401 {"detail":"Invalid token."}.
    // Other errors (rate limits, outages, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v1/channels/?limit=1',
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
