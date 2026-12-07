import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Tinify has no read-only account endpoint. Like the official clients' validate(), this makes a dummy POST /shrink
// with no image: nothing is compressed, a valid key gets 400 (no image to decode) and an invalid key gets 401.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // POST /shrink (Compressing images): https://tinypng.com/developers/reference#compressing-images
    // The official clients' validate() makes this same dummy request: https://tinypng.com/developers/reference/nodejs
    // 401 Unauthorized "Credentials are invalid." means the key is missing or invalid; 400 means the request (image) is invalid
    // https://tinypng.com/developers/reference#error-handling
    // Other errors (429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'POST',
            endpoint: '/shrink',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401) {
            throw new Error('Invalid credentials');
        }
        if (status === 400) {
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
