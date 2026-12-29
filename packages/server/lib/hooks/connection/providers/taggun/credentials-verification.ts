import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Taggun has no identity or account endpoint, and every documented GET is plan-gated: a valid key on a plan
// without Campaign Validation gets 400, so a plain endpoint check would reject valid keys.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /api/validation/v1/campaign/settings/list (List Campaign IDs): 200 lists the campaign IDs (may be empty),
    // 400 "Please contact Taggun for the feature Campaign Validation" means the key was accepted but the account lacks the feature,
    // 403 "Invalid authentication credentials" means the key is invalid and 401 "No API key found in request" that it is missing
    // https://developers.taggun.io/reference/list-campaign-ids
    // https://developers.taggun.io/reference/overview
    // Other errors (429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/api/validation/v1/campaign/settings/list',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const { status, message } = errorDetails(err);
        if (status === 401 || status === 403) {
            throw new Error('Invalid credentials');
        }
        if (status === 400 && message?.startsWith('Please contact Taggun for the feature')) {
            return;
        }
        throw err;
    }
}

function errorDetails(err: unknown): { status: number | undefined; message: string | undefined } {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return { status: undefined, message: undefined };
    }
    const response = err.response;
    const status = 'status' in response && typeof response.status === 'number' ? response.status : undefined;

    let data: unknown = 'data' in response ? response.data : undefined;
    // the body may come back as text when it was not parsed as JSON
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return { status, message: undefined };
        }
    }

    const message = typeof data === 'object' && data !== null && 'message' in data && typeof data.message === 'string' ? data.message : undefined;
    return { status, message };
}
