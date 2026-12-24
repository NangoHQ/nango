import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Context.dev has no identity endpoint. GET /v1/org/usage is read-only, costs no credits and needs the logs:read permission,
// so a valid restricted key without it gets 403 INSUFFICIENT_PERMISSIONS while a wrong, missing or disabled key gets 401.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v1/org/usage: https://docs.context.dev/api-reference/usage/retrieve
    // 401 UNAUTHORIZED / NOT_FOUND / DISABLED for a wrong, missing or disabled key, 403 INSUFFICIENT_PERMISSIONS for a restricted key:
    // https://docs.context.dev/optimization/error-codes
    // Other errors (429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v1/org/usage',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const response = errorResponse(err);
        if (response?.status === 401) {
            throw new Error('Invalid credentials');
        }
        if (response?.status === 403 && errorCode(response.data) === 'INSUFFICIENT_PERMISSIONS') {
            // A valid restricted key without logs:read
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
    if (typeof body === 'object' && body !== null && 'error_code' in body && typeof body.error_code === 'string') {
        return body.error_code;
    }
    return undefined;
}
