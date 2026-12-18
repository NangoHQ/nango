import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// NetLicensing has no endpoint every API key can read: the default Licensee role may only validate,
// transfer and create shop tokens, so a valid key with too little role gets 403. Only 401 proves the key is wrong.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /core/v2/rest/utility/licenseTypes (License Types list, required role Analytics+)
    // https://netlicensing.io/wiki/utility-services#license-types-list
    // 401 (missing or wrong credentials) and 403 (valid credentials, role may not call the operation) are documented here
    // https://netlicensing.io/wiki/api-conventions
    // https://netlicensing.io/wiki/security
    // Other errors (429, outages, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/core/v2/rest/utility/licenseTypes',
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

// The status decides, so the body (JSON, XML or text) is not parsed
function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    const response = err.response;
    return 'status' in response && typeof response.status === 'number' ? response.status : undefined;
}
