import type { InternalNango as Nango } from '../../credentials-verification-script.js';
import type { GenderapiIoUsageResponse } from './types.js';

export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /api/v2/usage, free and read-only, with no parameters; Nango adds the Authorization: Bearer header.
    // https://www.genderapi.io/docs/v2/credits-and-usage
    // A missing, malformed or unknown key does not fail: it falls back to the IP trial with a 200 and
    // meta.access.mode "ip_trial" (reason api_key_invalid or api_key_not_found); a valid key gets mode "api_key".
    // A recognised but disabled, expired or restricted key is rejected instead.
    // https://www.genderapi.io/docs/v2/authentication
    // Rejected access answers 401 or 403.
    // https://www.genderapi.io/docs/v2/errors-and-retries
    // Other failures (429, 5xx, network errors, undocumented statuses) are rethrown as they are.
    let response;
    try {
        response = await nango.proxy({
            method: 'GET',
            endpoint: '/api/v2/usage',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401 || status === 403) {
            throw new Error('Invalid credentials');
        }
        throw err;
    }

    const body = parseBody('data' in response ? response.data : undefined);
    const mode = body?.meta?.access?.mode;

    if (mode === 'api_key') {
        return;
    }

    if (mode === 'ip_trial' || mode === 'unauthenticated') {
        throw new Error('Invalid credentials');
    }

    throw new Error('Unexpected response from the GenderAPI.io API');
}

function parseBody(raw: unknown): GenderapiIoUsageResponse | null {
    let data: unknown = raw;
    // the body may arrive as text if it was not parsed
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return null;
        }
    }
    return typeof data === 'object' && data !== null ? (data as GenderapiIoUsageResponse) : null;
}

function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    return 'status' in err.response && typeof err.response.status === 'number' ? err.response.status : undefined;
}
