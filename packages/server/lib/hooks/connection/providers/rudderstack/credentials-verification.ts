import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// RudderStack has no identity endpoint. The tracking plans list works with workspace tokens, but a service access token
// scoped without Data Catalog access can get 403 there. A wrong token gets 401; a 403 still proves the token is valid.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v2/catalog/tracking-plans: https://www.rudderstack.com/docs/api/data-catalog-api/tracking-plans/
    // Service access tokens carry workspace permissions: https://www.rudderstack.com/docs/access-management/service-access-tokens/
    // Live check 2026-12-11: a valid token gets 200, a wrong token gets 401 {"message":"Unauthorized"}.
    // Other errors (rate limits, outages, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v2/catalog/tracking-plans',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401) {
            throw new Error('Invalid credentials');
        }
        if (status === 403) {
            return;
        }
        throw err;
    }
}

// The status decides, so the body (JSON or text) is not parsed
function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    const response = err.response;
    return 'status' in response && typeof response.status === 'number' ? response.status : undefined;
}
