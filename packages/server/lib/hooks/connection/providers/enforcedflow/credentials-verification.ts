import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// EnforcedFlow's only identity-like read (List routing groups) needs a key made by the account owner or an admin.
// A valid key of another role (e.g. agent) answers 403 forbidden, while a missing or unknown key answers 401 unauthenticated,
// so 2xx and 403 mean the key is valid and only 401 means it is wrong.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /api/v2/routing-groups (List routing groups): https://app.enforcedflow.com/docs/api/#list-routing-groups
    // 401 unauthenticated: the key is missing or matches no access key; 403 forbidden: beyond the member's role
    // https://app.enforcedflow.com/docs/api/#errors
    // Other errors (503 overloaded, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v2/routing-groups',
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
