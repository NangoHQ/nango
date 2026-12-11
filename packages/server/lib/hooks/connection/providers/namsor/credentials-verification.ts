import type { InternalNango as Nango } from '../../credentials-verification-script.js';
import type { NamsorApiKeyInfoResponse } from './types.js';

export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /api2/json/apiKeyInfo (Read API Key info), a free admin route with no parameters; Nango adds the X-API-KEY header.
    // https://github.com/namsor/namsor-java-sdk2/blob/master/docs/AdminApi.md#apiKeyInfo
    // An unknown key does not fail here: it gets a 200 with `disabled: true`, the field that marks
    // a key as temporarily or permanently disabled.
    // https://github.com/namsor/namsor-java-sdk2/blob/master/docs/APIKeyOut.md
    // A missing or incorrect key answers 401; a disabled key cannot be used (403 on other routes).
    // https://namsor.app/api-documentation/introduction/
    // Other failures (429, 5xx, network errors, undocumented statuses) are rethrown as they are.
    let response;
    try {
        response = await nango.proxy({
            method: 'GET',
            endpoint: '/NamSorAPIv2/api2/json/apiKeyInfo',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        if (errorStatus(err) === 401) {
            throw new Error('Invalid credentials');
        }
        throw err;
    }

    const body = parseBody('data' in response ? response.data : undefined);
    if (body === null) {
        throw new Error('Unexpected response from the NamSor API');
    }

    // Only a documented APIKeyOut body proves the key was read (an empty or unrelated object does not)
    if (typeof body.disabled !== 'boolean' && typeof body.apiKey !== 'string' && typeof body.api_key !== 'string' && typeof body.userId !== 'string') {
        throw new Error('Unexpected response from the NamSor API');
    }

    if (body.disabled === true) {
        throw new Error('Invalid credentials');
    }
}

function parseBody(raw: unknown): NamsorApiKeyInfoResponse | null {
    let data: unknown = raw;
    // the body may arrive as text if it was not parsed
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return null;
        }
    }
    return typeof data === 'object' && data !== null ? (data as NamsorApiKeyInfoResponse) : null;
}

function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    return 'status' in err.response && typeof err.response.status === 'number' ? err.response.status : undefined;
}
