import type { InternalNango as Nango } from '../../credentials-verification-script.js';
import type { IlertErrorResponse } from './types.js';

// ilert keys carry Read, Write and Delete permissions that follow the HTTP method, so a valid key created
// without Read permission gets 403 KEY_PERMISSION_ERROR on any GET. That answer still proves the key is real.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /users/current (Get the currently authenticated user):
    // https://docs.ilert.com/developer-docs/rest-api/api-reference/users
    // 401 (no Bearer token), 403 KEY_ERROR / ERROR ("The provided credentials are invalid.") and
    // 403 KEY_PERMISSION_ERROR (the key lacks the permission for this HTTP method):
    // https://docs.ilert.com/developer-docs/rest-api/api-keys#when-a-request-is-refused
    // Other failures (429, 5xx, network errors, undocumented statuses) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/users/current',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401) {
            throw new Error('Invalid credentials');
        }
        if (status === 403) {
            const code = parseBody(errorBody(err))?.code;
            if (code === 'KEY_PERMISSION_ERROR') {
                return;
            }
            if (code === 'KEY_ERROR' || code === 'ERROR') {
                throw new Error('Invalid credentials');
            }
        }
        throw err;
    }
}

function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    return 'status' in err.response && typeof err.response.status === 'number' ? err.response.status : undefined;
}

function errorBody(err: unknown): unknown {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    return 'data' in err.response ? err.response.data : undefined;
}

function parseBody(raw: unknown): IlertErrorResponse | null {
    let data: unknown = raw;
    // the body may arrive as text if it was not parsed
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return null;
        }
    }
    return typeof data === 'object' && data !== null ? (data as IlertErrorResponse) : null;
}
