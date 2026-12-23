import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// GET /v1/account needs the account:read scope. An unknown key gets 401 unauthorized. A 403 forbidden says why in
// error.details.reason: only "scope" (the key lacks account:read) means the key itself is valid; key_expired,
// key_revoked, suspended, account_deleted, ip_not_allowed and previous_secret mean it can't be used.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /v1/account (free, never cached): https://socialtap.dev/docs/reference/account/get/
    // 401 unauthorized and 403 forbidden with details.reason: https://socialtap.dev/docs/errors/
    // Other errors (429, 5xx, network errors) are rethrown as they are.
    try {
        await nango.proxy({
            method: 'GET',
            endpoint: '/v1/account',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401) {
            throw new Error('Invalid credentials');
        }
        if (status === 403) {
            const reason = forbiddenReason(err);
            if (reason === 'scope') {
                return;
            }
            throw new Error(`Invalid credentials${reason ? ` (${reason})` : ''}`);
        }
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

// error.details.reason from a 403 body: { "error": { "code": "forbidden", "details": { "reason": "scope", ... } } }
function forbiddenReason(err: unknown): string | undefined {
    const data = typeof err === 'object' && err !== null && 'response' in err ? (err.response as { data?: unknown } | null)?.data : undefined;
    const body: unknown = typeof data === 'string' ? safeParse(data) : data;
    if (typeof body !== 'object' || body === null || !('error' in body)) {
        return undefined;
    }
    const error = body.error;
    if (typeof error !== 'object' || error === null || !('details' in error)) {
        return undefined;
    }
    const details = error.details;
    if (typeof details !== 'object' || details === null || !('reason' in details)) {
        return undefined;
    }
    return typeof details.reason === 'string' ? details.reason : undefined;
}

function safeParse(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}
