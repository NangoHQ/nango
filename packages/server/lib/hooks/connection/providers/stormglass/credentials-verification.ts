import type { InternalNango as Nango } from '../../credentials-verification-script.js';

export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v2/elevation/point is the simplest authenticated read (only lat and lng); the docs have no account endpoint.
    // Its reference documents 403 Forbidden for a bad key, and 402 Payment required when a valid key has used its daily quota.
    // https://docs.stormglass.io/endpoints/elevation-point
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v2/elevation/point?lat=0&lng=0',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 402) {
            // the key is valid, it is only out of quota for today
            return;
        }
        if (status === 403) {
            throw new Error('Invalid credentials');
        }
        // rate limits, outages and network errors are not proof the key is wrong
        throw err;
    }
}

function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    const response = err.response;
    return 'status' in response && typeof response.status === 'number' ? response.status : undefined;
}
