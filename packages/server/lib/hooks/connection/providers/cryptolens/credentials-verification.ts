import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Devolens access tokens carry per-method permissions, so no read works for every valid token:
// a valid token without the Get Products permission is refused with 403. Only 401 means the token is wrong.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /product/GetProducts (Get Products), its documented error is "Access denied."
    // https://help.cryptolens.io/api-reference/generated/GetProducts
    // A wrong token gets 401 and a valid token without this permission gets 403.
    // Anything else (rate limits, outages, network errors) is rethrown as it is.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/product/GetProducts',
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
