import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// Argo CD's SessionService ignores authentication errors (AuthFuncOverride in server/session/session.go),
// so userinfo answers 200 to any token on every server. The token is valid only when the response says loggedIn.
// Do not replace this hook with a declarative proxy.verification: it would accept any token.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // GET /api/v1/session/userinfo (SessionService_GetUserInfo, "Get the current user's info", returns loggedIn and username)
    // https://cd.apps.argoproj.io/swagger-ui#/SessionService/SessionService_GetUserInfo
    // The argocd CLI command that calls it:
    // https://argo-cd.readthedocs.io/en/stable/user-guide/commands/argocd_account_get-user-info/
    // SessionService skips auth checks and drops the auth error:
    // https://github.com/argoproj/argo-cd/blob/master/server/session/session.go
    // A wrong token gets 200 without loggedIn on every server; 401/403 only come from a proxy in front of Argo CD.
    // Other errors (outages, network errors) are rethrown as they are.
    let response: unknown;
    try {
        response = await nango.proxy({
            method: 'GET',
            endpoint: '/v1/session/userinfo',
            providerConfigKey: provider_config_key
        });
    } catch (err) {
        const status = errorStatus(err);
        if (status === 401 || status === 403) {
            throw new Error('Invalid credentials');
        }
        throw err;
    }

    if (!isLoggedIn(response)) {
        throw new Error('Invalid credentials');
    }
}

function isLoggedIn(response: unknown): boolean {
    if (typeof response !== 'object' || response === null || !('data' in response)) {
        return false;
    }

    let data: unknown = response.data;
    // the body may come back as text if it was not parsed as JSON
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return false;
        }
    }

    return typeof data === 'object' && data !== null && 'loggedIn' in data && data.loggedIn === true;
}

function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    const response = err.response;
    return 'status' in response && typeof response.status === 'number' ? response.status : undefined;
}
