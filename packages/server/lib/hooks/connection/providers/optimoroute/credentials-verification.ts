import type { InternalNango as Nango } from '../../credentials-verification-script.js';
import type { OptimoRouteResponse } from './types.js';

// The general error codes AUTH_KEY_MISSING and AUTH_KEY_UNKNOWN reject a missing or wrong key
const INVALID_KEY_CODES = ['AUTH_KEY_MISSING', 'AUTH_KEY_UNKNOWN'];

export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v1/get_routes (Get Routes) only needs a date, so it answers any valid key whatever the account holds
    // https://optimoroute.com/api/#get-routes
    // Errors come back in the JSON body as `success: false` with a `code` (the API answers a wrong key with a 200);
    // AUTH_KEY_UNKNOWN means "a wrong authentication key was supplied"
    // https://optimoroute.com/api/#introduction-general-error-codes
    // Other errors (ERR_TOO_MANY_CONNECTIONS, ERR_INTERNAL, outages, network errors) are reported as they are.
    let body: OptimoRouteResponse | null;
    try {
        const response = await nango.proxy({
            method: 'GET',
            endpoint: '/v1/get_routes?date=2013-12-20',
            providerConfigKey: provider_config_key
        });
        body = parseBody('data' in response ? response.data : undefined);
    } catch (err) {
        if (isInvalidKey(parseBody(errorBody(err)))) {
            throw new Error('Invalid credentials');
        }
        throw err;
    }

    if (body?.success === true) {
        return;
    }

    if (isInvalidKey(body)) {
        throw new Error('Invalid credentials');
    }

    if (body?.success === false) {
        throw new Error(`OptimoRoute API error ${body.code ?? 'unknown'}: ${body.message ?? 'no message'}`);
    }

    throw new Error('Unexpected response from the OptimoRoute API');
}

function errorBody(err: unknown): unknown {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    return 'data' in err.response ? err.response.data : undefined;
}

function parseBody(raw: unknown): OptimoRouteResponse | null {
    let data: unknown = raw;
    // the body may arrive as text if it was not parsed
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return null;
        }
    }
    return typeof data === 'object' && data !== null ? (data as OptimoRouteResponse) : null;
}

function isInvalidKey(body: OptimoRouteResponse | null): boolean {
    return body?.success === false && INVALID_KEY_CODES.includes(String(body.code ?? ''));
}
