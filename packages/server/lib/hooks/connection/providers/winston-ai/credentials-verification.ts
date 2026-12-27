import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Winston AI has no read-only account endpoint: every endpoint analyses content and charges credits.
// This POSTs to AI text detection with no text, so nothing is analysed or charged:
// a valid key gets 400 (invalid arguments) and an invalid key gets 401.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // POST /v2/ai-content-detection (AI text detection): https://docs.gowinston.ai/api-reference/v2/ai-content-detection/post
    // 401 UNAUTHORIZED "Pass a valid API key in the Authorization header as a Bearer token." means the key is invalid;
    // 400 BAD_REQUEST means the arguments (the missing text) are invalid.
    // Other errors (429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'POST',
            endpoint: '/v2/ai-content-detection',
            providerConfigKey: provider_config_key,
            data: {}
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
