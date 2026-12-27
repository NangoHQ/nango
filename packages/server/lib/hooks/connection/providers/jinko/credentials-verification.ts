import type { InternalNango as Nango } from '../../credentials-verification-script.js';
import type { JinkoErrorResponse } from './types.js';

// Jinko has no identity endpoint, and its cheapest key-only read is metered and scope-checked, so a valid key
// can be refused with 402 PAYMENT_REQUIRED (organization out of credit) or 403 FORBIDDEN (key lacks the route's scope).
// Both leave the key valid; only 401 AUTH_REQUIRED means the key is wrong.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v1/destination (Rank the top destinations by travel demand):
    // https://docs.gojinko.com/api/destination
    // 401 AUTH_REQUIRED (key missing, malformed, expired or not valid for this environment), 402 PAYMENT_REQUIRED and
    // 403 FORBIDDEN (the key is fine in both cases):
    // https://docs.gojinko.com/concepts/errors
    // Other failures (429, 5xx, network errors, undocumented statuses) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v1/destination',
            params: { origin: 'global', limit: '1' },
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401) {
            const code = parseBody(errorBody(err))?.error?.code;
            if (code === undefined || code === 'AUTH_REQUIRED') {
                throw new Error('Invalid credentials');
            }
        }
        if (status === 402 || status === 403) {
            return;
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

function parseBody(raw: unknown): JinkoErrorResponse | null {
    let data: unknown = raw;
    // the body may arrive as text if it was not parsed
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return null;
        }
    }
    return typeof data === 'object' && data !== null ? (data as JinkoErrorResponse) : null;
}
