import type { InternalNango as Nango } from '../../credentials-verification-script.js';

// W&B answers a well-formed key that does not exist with 200 {"data":{"viewer":null}}, not 401,
// so the key is valid only when the GraphQL viewer query returns the key's owner.
export default async function execute(nango: Nango) {
    const { provider_config_key } = nango.getConnection();

    // POST /graphql with the viewer query, as the W&B SDK does (W&B publishes no GraphQL reference page).
    // The /graphql endpoint, as the SDK's GraphQL client calls it (`${baseUrl}/graphql`):
    // https://raw.githubusercontent.com/wandb/wandb/main/core/internal/api/gql_client.go
    // The SDK's /graphql viewer query treats a null viewer as an invalid key ("please verify your API key is valid"):
    // https://raw.githubusercontent.com/wandb/wandb/main/wandb/apis/public/api.py
    // A malformed key gets 401. Other errors (429, outages, network errors) are rethrown as they are.
    let response: unknown;
    try {
        response = await nango.proxy({
            method: 'POST',
            endpoint: '/graphql',
            providerConfigKey: provider_config_key,
            headers: { 'content-type': 'application/json' },
            data: { query: '{ viewer { id } }' }
        });
    } catch (err) {
        if (errorStatus(err) === 401) {
            throw new Error('Invalid credentials');
        }
        throw err;
    }

    const viewer = readViewer(response);
    if (viewer === null) {
        throw new Error('Invalid credentials');
    }
    if (viewer === undefined) {
        throw new Error('Unexpected response from the W&B GraphQL API: no data.viewer field');
    }
}

// Returns the viewer object, null when the key is unknown, or undefined when the body has no data.viewer field.
function readViewer(response: unknown): object | null | undefined {
    if (typeof response !== 'object' || response === null || !('data' in response)) {
        return undefined;
    }

    let body: unknown = response.data;
    // the body may come back as text if it was not parsed as JSON
    if (typeof body === 'string') {
        try {
            body = JSON.parse(body);
        } catch {
            return undefined;
        }
    }

    if (typeof body !== 'object' || body === null || !('data' in body)) {
        return undefined;
    }
    const data = body.data;
    if (typeof data !== 'object' || data === null || !('viewer' in data)) {
        return undefined;
    }
    const viewer = data.viewer;
    if (viewer === null) {
        return null;
    }
    return typeof viewer === 'object' ? viewer : undefined;
}

function errorStatus(err: unknown): number | undefined {
    if (typeof err !== 'object' || err === null || !('response' in err) || typeof err.response !== 'object' || err.response === null) {
        return undefined;
    }
    const response = err.response;
    return 'status' in response && typeof response.status === 'number' ? response.status : undefined;
}
