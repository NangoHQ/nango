import type { InternalNango as Nango } from '../../credentials-verification-script.js';

export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /business lists the account's businesses and needs only the access key
    // https://eversign.com/api/documentation/methods#list-businesses
    // A valid key gets 200 with a JSON array of businesses. Xodo Sign answers a rejected key with a 200 and
    // `{"success": false, "error": {"code": 101, "type": "invalid_access_key", ...}}` (also `missing_access_key` and
    // `inactive_user`): https://eversign.com/api/documentation/methods#errors
    // Non-2xx answers (429, 5xx) and network errors are rethrown by the proxy as they are.
    const response = await nango.proxy({
        method: 'GET',
        endpoint: '/business',
        providerConfigKey: provider_config_key
    });

    const data = parseBody(response);

    // The documented success envelope: an array of businesses
    if (Array.isArray(data)) {
        return;
    }

    const errorType = failureType(data);
    if (errorType && REJECTED_KEY_TYPES.includes(errorType)) {
        throw new Error('Invalid credentials');
    }

    // Any other answer (another `success: false` error or an unexpected body) is not proof of a valid key
    throw new Error(`Unexpected response from Xodo Sign when verifying the key${errorType ? `: ${errorType}` : ''}`);
}

const REJECTED_KEY_TYPES = ['invalid_access_key', 'missing_access_key', 'inactive_user'];

function parseBody(response: unknown): unknown {
    if (typeof response !== 'object' || response === null || !('data' in response)) {
        return undefined;
    }
    const data: unknown = response.data;
    // the body may arrive as text if it was not parsed
    if (typeof data === 'string') {
        try {
            return JSON.parse(data);
        } catch {
            return undefined;
        }
    }
    return data;
}

function failureType(data: unknown): string | undefined {
    if (typeof data !== 'object' || data === null || !('success' in data) || data.success !== false) {
        return undefined;
    }
    if (!('error' in data) || typeof data.error !== 'object' || data.error === null || !('type' in data.error)) {
        return 'unknown_error';
    }
    return typeof data.error.type === 'string' ? data.error.type : 'unknown_error';
}
