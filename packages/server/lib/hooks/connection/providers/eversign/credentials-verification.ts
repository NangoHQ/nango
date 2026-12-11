import type { InternalNango as Nango } from '../../credentials-verification-script.js';

export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /business lists the account's businesses and needs only the access key
    // https://eversign.com/api/documentation/methods#list-businesses
    // Xodo Sign answers a rejected key with a 200 and `{"success": false, "error": {"code": 101, "type": "invalid_access_key", ...}}`
    // (also `missing_access_key` and `inactive_user`): https://eversign.com/api/documentation/methods#errors
    // Non-2xx answers (429, 5xx) and network errors are rethrown by the proxy as they are.
    const response = await nango.proxy({
        method: 'GET',
        endpoint: '/business',
        providerConfigKey: provider_config_key
    });

    if (isRejectedKey(response)) {
        throw new Error('Invalid credentials');
    }
}

const REJECTED_KEY_TYPES = ['invalid_access_key', 'missing_access_key', 'inactive_user'];

function isRejectedKey(response: unknown): boolean {
    if (typeof response !== 'object' || response === null || !('data' in response)) {
        return false;
    }

    let data: unknown = response.data;
    // the body may arrive as text if it was not parsed
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return false;
        }
    }

    if (typeof data !== 'object' || data === null || !('success' in data) || data.success !== false) {
        return false;
    }

    if (!('error' in data) || typeof data.error !== 'object' || data.error === null || !('type' in data.error)) {
        return false;
    }

    return typeof data.error.type === 'string' && REJECTED_KEY_TYPES.includes(data.error.type);
}
