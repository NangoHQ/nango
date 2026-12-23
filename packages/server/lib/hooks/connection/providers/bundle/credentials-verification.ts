import type { InternalNango as Nango } from '../../credentials-verification-script.js';

const INVALID_AUTH_ERRORS = ['invalid_auth', 'not_authed'];

// Bundle's Web API answers HTTP 200 for a bad token too, with {"ok": false, "error": "invalid_auth"} in the body,
// so the body decides whether the token is valid.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /api/auth.test checks a token and needs no scope: https://bundle.direct/developers/reference#auth.test
    // invalid_auth (unknown or revoked token) and not_authed (no token), answered with HTTP 200 and "ok": false:
    // https://bundle.direct/developers/errors
    // Other errors (429, 5xx, network errors) are rethrown as they are.
    let response: unknown;
    try {
        response = await nango.proxy({
            method: 'GET',
            endpoint: '/api/auth.test',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        if (isInvalidAuth(errorData(err))) {
            throw new Error('Invalid credentials');
        }
        throw err;
    }

    const body = parseBody(response !== null && typeof response === 'object' && 'data' in response ? response.data : undefined);
    if (isInvalidAuth(body)) {
        throw new Error('Invalid credentials');
    }
    if (typeof body === 'object' && body !== null && 'ok' in body && body.ok === true) {
        return;
    }

    const error = typeof body === 'object' && body !== null && 'error' in body ? String(body.error) : 'unexpected response';
    throw new Error(`Bundle auth.test failed: ${error}`);
}

// The body may be a JSON string when it was not sent as application/json
function parseBody(data: unknown): unknown {
    if (typeof data !== 'string') {
        return data;
    }
    try {
        return JSON.parse(data);
    } catch {
        return data;
    }
}

function isInvalidAuth(data: unknown): boolean {
    const body = parseBody(data);
    return (
        typeof body === 'object' &&
        body !== null &&
        'ok' in body &&
        body.ok === false &&
        'error' in body &&
        typeof body.error === 'string' &&
        INVALID_AUTH_ERRORS.includes(body.error)
    );
}

function errorData(err: unknown): unknown {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    return 'data' in err.response ? err.response.data : undefined;
}
