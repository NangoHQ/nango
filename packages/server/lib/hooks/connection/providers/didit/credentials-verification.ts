import type { InternalNango as Nango } from '../../credentials-verification-script.js';

export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v3/sessions/ (List sessions), a cheap read that works on an empty account
    // https://docs.didit.me/sessions-api/list-sessions
    // A wrong, malformed, revoked or expired key gets 401. Keys can be scoped per resource and to IPs,
    // so a valid key without access to sessions gets 403 ("This API key has no access to this endpoint."):
    // 403 still means the key is valid, unless its code says the key's application or organization was deleted.
    // https://docs.didit.me/integration/api-errors
    // Anything else (rate limits, outages, network errors) is rethrown as it is.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v3/sessions/?limit=1',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const response = errorResponse(err);
        if (response?.status === 401) {
            throw new Error('Invalid credentials');
        }
        if (response?.status === 403) {
            if (DELETED_CODES.includes(errorCode(response.data) ?? '')) {
                throw new Error('Invalid credentials');
            }
            return;
        }
        throw err;
    }
}

const DELETED_CODES = ['application_deleted', 'organization_deleted'];

function errorResponse(err: unknown): { status: number; data: unknown } | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    if (!('status' in err.response) || typeof err.response.status !== 'number') {
        return undefined;
    }
    return { status: err.response.status, data: 'data' in err.response ? err.response.data : undefined };
}

function errorCode(data: unknown): string | undefined {
    let body = data;
    // the body may arrive as text if it was not parsed
    if (typeof body === 'string') {
        try {
            body = JSON.parse(body);
        } catch {
            return undefined;
        }
    }
    if (typeof body !== 'object' || body === null || !('code' in body) || typeof body.code !== 'string') {
        return undefined;
    }
    return body.code;
}
