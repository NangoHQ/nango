import { createServer } from 'node:http';
import { inspect } from 'node:util';

import express from 'express';
import getPort from 'get-port';
import { expect } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';
import { migrate as migrateKeystore } from '@nangohq/keystore';
import { migrateLogsMapping } from '@nangohq/logs';

import { router } from '../routes.js';
import { tasks } from '../tasks/index.js';

import type { APIEndpoints, APIEndpointsPicker, APIEndpointsPickerWithPath, DBUser } from '@nangohq/types';
import type { Server } from 'node:http';

function uriParamsReplacer(tpl: string, data: Record<string, any>) {
    let res = tpl;
    for (const [key, value] of Object.entries(data)) {
        res = res.replace(`:${key}`, value);
    }
    return res;
}

/**
 * Type safe API fetch
 */
export function apiFetch(baseUrl: string) {
    return async function apiFetch<
        TPath extends APIEndpoints['Path'],
        TMethod extends APIEndpointsPickerWithPath<TPath>['Method'],
        TEndpoint extends APIEndpointsPicker<TMethod, TPath>
    >(
        path: TPath,
        {
            method,
            query,
            token,
            session,
            body,
            params,
            headers: additionalHeaders
        }: { token?: string; session?: string; headers?: Record<string, string> } & (TMethod extends 'GET' ? { method?: TMethod } : { method: TMethod }) &
            (TEndpoint['Querystring'] extends never ? { query?: never } : { query: TEndpoint['Querystring'] }) &
            (TEndpoint['Body'] extends never ? { body?: never } : { body: TEndpoint['Body'] }) &
            (TEndpoint['Params'] extends never ? { params?: never } : { params: TEndpoint['Params'] }) &
            (TEndpoint['Headers'] extends never
                ? { headers?: Record<string, string> }
                : {} extends TEndpoint['Headers']
                  ? { headers?: TEndpoint['Headers'] }
                  : { headers: TEndpoint['Headers'] })
    ): Promise<{ res: Response; json: APIEndpointsPicker<TMethod, TPath>['Reply'] }> {
        const url = new URL(`${baseUrl}${path}`);
        if (query) {
            Object.entries(query).forEach(([name, value]) => {
                if (Array.isArray(value)) {
                    for (const el of value) {
                        url.searchParams.append(name, el);
                    }
                    return;
                }
                if (value && typeof value === 'object') {
                    for (const [childKey, childValue] of Object.entries(value)) {
                        url.searchParams.append(`${name}[${childKey}]`, String(childValue));
                    }
                    return;
                }
                url.searchParams.set(name, value || '');
            });
        }
        const headers = new Headers();

        if (token) {
            headers.append('Authorization', `Bearer ${token}`);
        }

        if (session) {
            headers.append('Cookie', session);
        }

        if (body) {
            headers.append('content-type', 'application/json');
        }
        if (additionalHeaders) {
            for (const [k, v] of Object.entries(additionalHeaders)) {
                if (v) {
                    headers.set(k, v as string);
                }
            }
        }

        const res = await fetch(params ? uriParamsReplacer(url.href, params) : url, {
            method: method || 'GET',
            headers,
            body: body ? JSON.stringify(body) : null
        });

        let json: any = null;
        if (res.status !== 204) {
            json = await res.json();
        }

        return { res, json: json || {} };
    };
}

/**
 * Assert API response is an error
 */
export function isError<TType extends Record<string, any>>(
    json: TType extends { json: any } ? never : TType
): asserts json is Extract<TType extends { json: any } ? never : TType, { error: any }> {
    if (!('error' in json)) {
        console.log('isError', inspect(json, true, 100));
        throw new Error('Response is not an error');
    }
}

/**
 * Assert API response is a success
 */
export function isSuccess<TType extends Record<string, any>>(
    json: TType extends { json: any } ? never : TType
): asserts json is Exclude<TType extends { json: any } ? never : TType, { error: any }> {
    if (json && 'error' in json) {
        console.log('isSuccess', inspect(json, true, 100));
        throw new Error('Response is not a success');
    }
}

/**
 * Check if an endpoint is protected by some auth
 */
export function shouldBeProtected({ res, json }: { res: Response; json: any }) {
    isError(json);
    expect(json).toStrictEqual({
        error: { message: 'Authentication failed. The request is missing the Authorization header.', payload: {}, code: 'missing_auth_header' }
    });
    expect(res.status).toBe(401);
}

/** Session auth resolves the environment from the query, so it rejects the request before the handler runs. */
export function shouldRequireSessionEnv({ res, json }: { res: Response; json: any }) {
    isError(json);
    expect(json).toStrictEqual({ error: { code: 'invalid_env' } });
    expect(res.status).toBe(401);
}

/**
 * Check if an endpoint requires the query params to be set
 */
export function shouldRequireQueryEnv({ res, json }: { res: Response; json: any }) {
    isError(json);
    expect(json).toStrictEqual({
        error: {
            code: 'invalid_query_params',
            errors: [{ code: 'invalid_type', message: 'Invalid input: expected string, received undefined', path: ['env'] }]
        }
    });
    expect(res.status).toBe(400);
}

/**
 * Run the API in the test
 */
export async function runServer(): Promise<{ server: Server; url: string; fetch: ReturnType<typeof apiFetch> }> {
    await multipleMigrations();
    await migrateLogsMapping();
    await migrateKeystore(db.knex);
    await tasks.migrate();

    const app = express();
    app.set('query parser', 'extended');
    // Mirrors server.ts, so req.ip resolves the way it does behind the ingress.
    app.set('trust proxy', 1);
    app.use(router);
    const server = createServer(app);
    const port = await getPort();
    return new Promise((resolve) => {
        server.listen(port, () => {
            const url = `http://localhost:${port}`;
            resolve({ server, url, fetch: apiFetch(url) });
        });
    });
}

/**
 * Get connect session token
 * @param api
 * @param secret
 * @returns connect session token
 * @throws Error if no connect session token
 * @example const token = await getConnectSessionToken(api, env);
 */
export async function getConnectSessionToken(api: Awaited<ReturnType<typeof runServer>>, secret: string) {
    const endUserId = Math.random().toString(36).substring(7);
    const getSession = await fetch(`${api.url}/connect/sessions`, {
        method: 'POST',
        body: JSON.stringify({ end_user: { id: endUserId, email: `${endUserId}@domain.com` } }),
        headers: { Authorization: `Bearer ${secret}`, 'content-type': 'application/json' }
    });
    const {
        data: { token }
    } = (await getSession.json()) as { data: { token: string } };
    if (!token) throw new Error('No connect session token');
    return token;
}

// Needs a WorkOS mock whose `getAuthorizationUrl` puts `state` in the returned URL.
export async function startManagedLogin(
    api: Awaited<ReturnType<typeof runServer>>,
    { body = {}, session }: { body?: Record<string, unknown>; session?: string } = {}
): Promise<{ session: string; state: string }> {
    const res = await fetch(`${api.url}/api/v1/account/managed/signup`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(session ? { Cookie: session } : {}) },
        body: JSON.stringify({ provider: 'GoogleOAuth', ...body })
    });
    if (res.status !== 200) {
        throw new Error(`Managed signup failed with ${res.status}: ${await res.text()}`);
    }
    const { data } = (await res.json()) as { data: { url: string } };
    const state = new URL(data.url).searchParams.get('state');
    const cookie = res.headers.getSetCookie()[0]?.split(';')[0] ?? session;
    if (!state || !cookie) {
        throw new Error('Managed signup returned no state or session cookie');
    }
    return { session: cookie, state };
}

export function managedCallback(
    api: Awaited<ReturnType<typeof runServer>>,
    { code = 'oauth_code_123', login, headers = {} }: { code?: string; login?: { session: string; state: string }; headers?: Record<string, string> }
): Promise<Response> {
    const params = new URLSearchParams({ code });
    if (login) params.set('state', login.state);
    return fetch(`${api.url}/api/v1/login/callback?${params.toString()}`, {
        redirect: 'manual',
        headers: { ...headers, ...(login ? { Cookie: [headers['Cookie'], login.session].filter(Boolean).join('; ') } : {}) }
    });
}

export async function authenticateUser(api: Awaited<ReturnType<typeof runServer>>, user: DBUser, password: string = 'Password123!'): Promise<string> {
    const { res } = await api.fetch('/api/v1/account/signin', {
        method: 'POST',
        body: { email: user.email, password }
    });
    if (!res.ok) {
        throw new Error('Failed to authenticate user');
    }
    const setCookie = res.headers.getSetCookie();
    if (!setCookie || setCookie.length === 0) {
        throw new Error('No cookies');
    }

    // Only grab `nango_session=...`
    return setCookie[0]!.split(';')[0]!;
}
