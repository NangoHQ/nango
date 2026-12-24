import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Buddy Punch has no identity endpoint and every endpoint needs a resource scope. A valid key without employees:read
// gets 403 insufficient_permissions; a wrong, revoked or legacy key gets 401. Only a 401 proves the key is wrong.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /employee?limit=1 (List Employees, read-only): https://api2.buddypunch.com/docs/#tag/employees/GET/employee
    // 401 authentication_error (api_key_invalid, legacy_key_unsupported) and 403 insufficient_permissions:
    // https://api2.buddypunch.com/guides/errors.md
    // Other errors (other 403 codes such as account_paused, 429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/employee',
            params: { limit: '1' },
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const response = errorResponse(err);
        if (response?.status === 401) {
            throw new Error('Invalid credentials');
        }
        if (response?.status === 403 && errorCode(response.data) === 'insufficient_permissions') {
            // A valid key without the employees:read scope
            return;
        }
        throw err;
    }
}

function errorResponse(err: unknown): { status: number | undefined; data: unknown } | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    const response = err.response;
    return {
        status: 'status' in response && typeof response.status === 'number' ? response.status : undefined,
        data: 'data' in response ? response.data : undefined
    };
}

// error.code from { "error": { "type": "authorization_error", "code": "insufficient_permissions", ... } }
function errorCode(data: unknown): string | undefined {
    let body: unknown = data;
    // the body may arrive as text if the content type is not JSON
    if (typeof body === 'string') {
        try {
            body = JSON.parse(body);
        } catch {
            return undefined;
        }
    }
    if (typeof body !== 'object' || body === null || !('error' in body)) {
        return undefined;
    }
    const error = body.error;
    return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
}
