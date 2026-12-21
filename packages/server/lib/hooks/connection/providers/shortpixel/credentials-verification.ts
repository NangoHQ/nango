import type { InternalNango as Nango } from '../../credentials-verification-script.js';

const INVALID_KEY_CODES = [-401, -402];
// -403 "Quota exceeded": the key is valid, its account is out of credits.
const VALID_KEY_ERROR_CODES = [-403];

export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v2/api-status.php returns how many credits the API key has; it is read-only.
    // https://shortpixel.com/knowledge-base/article/shortpixels-cdn---api-endpoints/
    // ShortPixel answers with a 200 and the outcome in the body's Status.Code: a positive code is a success, -401 "Invalid API key"
    // and -402 "Wrong API Key" mean the key is invalid, -403 "Quota exceeded" means a valid key without credits:
    // https://shortpixel.com/api-docs
    // Non-2xx answers (429, 5xx) and network errors are rethrown by the proxy as they are.
    const response = await nango.proxy({
        method: 'GET',
        endpoint: '/v2/api-status.php',
        providerConfigKey: provider_config_key
    });

    const code = statusCode(response);
    if (code === undefined) {
        throw new Error('Unexpected response from ShortPixel: no Status.Code in the api-status body');
    }
    if (INVALID_KEY_CODES.includes(code)) {
        throw new Error('Invalid credentials');
    }
    if (code > 0 || VALID_KEY_ERROR_CODES.includes(code)) {
        return;
    }
    // Any other error code (-305 unknown error, -500 maintenance) does not show the key is valid
    throw new Error(`ShortPixel could not confirm the API key (Status.Code ${code})`);
}

function statusCode(response: unknown): number | undefined {
    if (typeof response !== 'object' || response === null || !('data' in response)) {
        return undefined;
    }

    let data: unknown = response.data;
    // the body may arrive as text if it was not parsed
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return undefined;
        }
    }

    if (Array.isArray(data)) {
        data = data[0];
    }

    if (typeof data !== 'object' || data === null || !('Status' in data)) {
        return undefined;
    }

    const status: unknown = data.Status;
    if (typeof status !== 'object' || status === null || !('Code' in status)) {
        return undefined;
    }

    // Code may be sent as a number or a string, e.g. -402 or "-402"
    const code = Number(status.Code);
    return Number.isFinite(code) ? code : undefined;
}
