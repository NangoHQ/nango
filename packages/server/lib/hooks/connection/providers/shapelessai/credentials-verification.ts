import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Every ShapelessAI route needs a scope (read, write or publish), so no route accepts every valid key.
// A valid key without the read scope gets 403 from /api/me, an unknown or revoked key gets 401; a 403 still proves the key is valid.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /api/me (who am I: account, plan, credit balance; read scope), under Identity and accounts:
    // https://shapelessai.com/docs/api#identity-and-accounts
    // 401 (unknown or revoked key) and 403 (the key lacks the scope the route needs): https://shapelessai.com/docs/auth
    // Other errors (429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/api/me',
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
