import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Stackby personal access tokens are scoped and can be limited to specific stacks: a valid token without access
// to the resource gets 403, so a plain 2xx check would reject valid scoped tokens.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v1/workspaceAct/list (List workspaces): https://stackby.com/developers/web/api/list-workspaces
    // 401 INVALID_API_KEY "Missing or invalid api-key" means the key is invalid;
    // 403 "Valid credentials but insufficient permissions for this resource" means the key was accepted
    // https://stackby.com/developers/web/api/error-codes-handling
    // Other errors (429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v1/workspaceAct/list',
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
