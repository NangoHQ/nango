import type { InternalNango as Nango } from '../../credentials-verification-script.js';

export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v1/sessions lists recorded sessions of the token's website (needs the users.sessions:read scope)
    // https://livesession.dev/docs/api/rest/get-sessions
    // Errors use the ErrorResponse body (error.type such as authentication_error, error.http_status_code)
    // https://livesession.dev/docs/api/rest/objects/ErrorResponse
    // A wrong or revoked token gets 401. A valid token created without the users.sessions:read scope gets 403,
    // so 403 still means the token is valid. Anything else (rate limits, outages, network errors) is rethrown as it is.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v1/sessions?size=1',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 403) {
            return;
        }
        if (status === 401) {
            throw new Error('Invalid credentials');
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
