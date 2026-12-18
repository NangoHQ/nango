import type { InternalNango as Nango } from '../../credentials-verification-script.js';

export default async function execute(nango: Nango) {
    const { provider_config_key, credentials } = nango.getConnection();
    const apiKey = 'apiKey' in credentials && typeof credentials.apiKey === 'string' ? credentials.apiKey.trim() : '';

    // POST /v1/oauth2/introspect (Token Introspection, RFC 7662, in the Kaggle Public API docs) reports whether a token is active.
    // Public read endpoints such as /v1/datasets/list answer 200 with any key, so they cannot prove the key is valid.
    // https://www.kaggle.com/docs/api
    // An expired, revoked or otherwise invalid token is answered with 200 {"active": false}:
    // https://www.kaggle.com/docs/api
    // The body holds only the user's token, so a 400 or 404 is about that token (live checks): a malformed one gets
    // 400 INVALID_ARGUMENT ("Token too small: ..."), and an unknown KGAT_ API token gets 404 NOT_FOUND. Both are a wrong key.
    let response: unknown;
    try {
        response = await nango.proxy({
            method: 'POST',
            endpoint: '/v1/oauth2/introspect',
            providerConfigKey: provider_config_key,
            data: { token: apiKey }
        });
    } catch (err) {
        const status = errorStatus(err);
        // 400: a malformed token, 404: an unknown token (see above), 401: rejected
        if (status === 400 || status === 401 || status === 404) {
            throw new Error('Invalid credentials');
        }
        // rate limits, outages and network errors are not proof the key is wrong
        throw err;
    }

    if (!isActive(response)) {
        throw new Error('Invalid credentials');
    }
}

function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    const response = err.response;
    return 'status' in response && typeof response.status === 'number' ? response.status : undefined;
}

function isActive(response: unknown): boolean {
    if (typeof response !== 'object' || response === null || !('data' in response)) {
        return false;
    }

    let data: unknown = response.data;
    // the body may come back as text when the content type is not JSON
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return false;
        }
    }

    return typeof data === 'object' && data !== null && 'active' in data && data.active === true;
}
