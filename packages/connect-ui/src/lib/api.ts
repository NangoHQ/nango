/* eslint-disable @typescript-eslint/no-explicit-any */

import { useGlobal } from './store';

import type { ApiError, Endpoint, GetConnectProvider, GetConnectSession, GetPublicListIntegrations, GetPublicProvider } from '@nangohq/types';

function uriParamsReplacer(tpl: string, data: Record<string, any>) {
    let res = tpl;
    for (const [key, value] of Object.entries(data)) {
        res = res.replace(`:${key}`, value);
    }
    return res;
}

export async function fetchApi<TEndpoint extends Endpoint<{ Path: any; Success: any; Method: any; Querystring?: any }>>(
    path: TEndpoint['Path'],
    opts: (TEndpoint['Method'] extends 'GET' ? { method?: TEndpoint['Method'] } : { method: TEndpoint['Method'] }) &
        (TEndpoint['Body'] extends never ? { body?: undefined } : { body: TEndpoint['Body'] }) &
        (TEndpoint['Querystring'] extends never ? { query?: undefined } : { query: TEndpoint['Querystring'] }) &
        (TEndpoint['Params'] extends never ? { params?: never } : { params: TEndpoint['Params'] }) &
        (TEndpoint['Headers'] extends never ? { headers?: Record<string, any> } : { headers: TEndpoint['Headers'] }),
    method?: RequestInit['method']
): Promise<TEndpoint['Success']> {
    const url = new URL(useGlobal.getState().apiURL);
    const resolvedPath: string = opts.params ? uriParamsReplacer(path, opts.params) : path;
    // Append instead of assigning to `url.pathname` directly, so a base path configured in
    // `apiURL` (e.g. a self-hosted reverse-proxy prefix) is preserved rather than replaced.
    url.pathname = `${url.pathname.replace(/\/+$/, '')}${resolvedPath.startsWith('/') ? resolvedPath : `/${resolvedPath}`}`;

    if (opts?.query) {
        for (const key in opts.query) {
            if (typeof opts.query[key] === 'undefined' || (typeof opts.query[key] === 'string' && opts.query[key] === '')) {
                continue;
            }
            if (Array.isArray(opts.query[key])) {
                for (const val of opts.query[key] as any[]) {
                    url.searchParams.set(key, val);
                }
            } else {
                url.searchParams.set(key, opts.query[key]);
            }
        }
    }

    const headers = new Headers();
    if (opts?.body) {
        headers.append('content-type', 'application/json');
    }

    if (opts?.headers) {
        for (const [key, value] of Object.entries(opts.headers)) {
            if (typeof value === 'string') {
                headers.append(key, value);
            }
            if (Array.isArray(value)) {
                for (const val of value) {
                    if (typeof val === 'string') {
                        headers.append(key, val);
                    }
                }
            }
        }
    }

    const sessionToken = useGlobal.getState().sessionToken;
    headers.append('Authorization', `Bearer ${sessionToken}`);

    let res: Response;
    try {
        res = await fetch(url, {
            method: method || 'GET',
            body: opts?.body && JSON.stringify(opts.body),
            headers
        });
    } catch (err) {
        throw new NetworkError(err);
    }

    let json: TEndpoint['Reply'] | undefined;
    if (res.status !== 204) {
        try {
            json = (await res.json()) as TEndpoint['Reply'];
        } catch (err) {
            // A proxy or load balancer answers 502/503 with an HTML page; keep its status.
            if (res.ok) {
                throw err instanceof TypeError ? new NetworkError(err) : err;
            }
        }
    }
    if (res.status !== 200 || isError(json)) {
        throw new APIError({ res, json });
    }

    return json || {};
}

export function isError<TEndpoint extends Endpoint<{ Path: any; Success: any; Method: any }>['Reply']>(
    json: TEndpoint
): json is Exclude<TEndpoint, { data: any }> {
    return json && 'error' in (json as any);
}

export class APIError extends Error {
    details;
    constructor(details: { res: Response; json: Record<string, any> | ApiError<any> | undefined }) {
        super('err');
        this.details = details;
    }
}

export class NetworkError extends Error {
    original: unknown;
    constructor(original: unknown) {
        super('network_error');
        this.original = original;
    }
}

export function isTransientError(error: unknown): boolean {
    if (error instanceof APIError) {
        return error.details.res.status >= 500;
    }
    return error instanceof NetworkError;
}

/******************
 * ENDPOINTS
 ********************/

export async function getConnectSession() {
    return await fetchApi<GetConnectSession>('/connect/session', {});
}

export async function getIntegrations() {
    return await fetchApi<GetPublicListIntegrations>('/integrations', {});
}

export async function getProvider(params: GetConnectProvider['Params'], lang?: string): Promise<GetConnectProvider['Success']> {
    const headers = { 'accept-language': lang };
    try {
        return await fetchApi<GetConnectProvider>(`/connect/providers/:provider`, { params, headers });
    } catch (err) {
        if (!isMissingConnectProviderRoute(err)) {
            throw err;
        }
        // TODO(NAN-8672): remove this fallback once the endpoint is deprecated.
        return await fetchApi<GetPublicProvider>(`/providers/:provider`, { params, headers });
    }
}

/**
 * Whether the server lacks /connect/providers: an older server answers with the dashboard HTML (not JSON),
 * or a proxy with a plain 404. An unknown provider is a JSON `not_found` and doesn't count.
 */
function isMissingConnectProviderRoute(err: unknown): boolean {
    if (err instanceof SyntaxError) {
        return true;
    }
    if (err instanceof APIError && err.details.res.status === 404) {
        const json = err.details.json as ApiError<string> | undefined;
        return json?.error?.code !== 'not_found';
    }
    return false;
}
