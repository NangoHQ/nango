import type { InternalNango as Nango } from '../../credentials-verification-script.js';
import type { HeyzineErrorResponse } from './types.js';

export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /api1/flipbook-list (List flipbooks), a read-only list of the account's flipbooks; Nango adds the Authorization: Bearer header.
    // Endpoint: https://heyzine.com/api1/flipbook-list (documented as "GET https://heyzine.com/api1/flipbook-list" on https://heyzine.com/developers)
    // A valid key returns a JSON array. A wrong key returns {"success":false,"code":403,"msg":"Invalid user or api key"},
    // which comes back with an HTTP 200 status (and may come back as a real 403), so the body is checked.
    // Other failures (outages, rate limits, network errors) are rethrown as they are.
    let data: unknown;
    try {
        const response = await nango.proxy({
            method: 'GET',
            endpoint: '/api1/flipbook-list',
            providerConfigKey: provider_config_key
        });
        data = parseBody('data' in response ? response.data : undefined);
    } catch (err) {
        const status = errorStatus(err);
        if (status === 403 || isInvalidKeyBody(parseBody(errorBody(err)))) {
            throw new Error('Invalid credentials');
        }
        throw err;
    }

    if (Array.isArray(data)) {
        return;
    }

    if (isInvalidKeyBody(data)) {
        throw new Error('Invalid credentials');
    }

    const body = typeof data === 'object' && data !== null ? (data as HeyzineErrorResponse) : null;
    if (body?.success === false) {
        throw new Error(`Heyzine API error ${String(body.code ?? 'unknown')}: ${body.msg ?? 'no message'}`);
    }

    throw new Error('Unexpected response from the Heyzine API');
}

function isInvalidKeyBody(data: unknown): boolean {
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
        return false;
    }
    const body = data as HeyzineErrorResponse;
    return body.success === false && String(body.code) === '403';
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

function parseBody(raw: unknown): unknown {
    // the body may arrive as text if it was not parsed
    if (typeof raw === 'string') {
        try {
            return JSON.parse(raw);
        } catch {
            return raw;
        }
    }
    return raw;
}
