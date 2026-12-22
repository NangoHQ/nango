import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { APIError, getConnectSession, getIntegrations, getProvider } from './api.js';
import { useGlobal } from './store.js';

const BASE_PATH_API_URL = 'https://example.com/base/path';

function mockFetchOnce(status = 200, body: unknown = { data: {} }) {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

describe('fetchApi base path handling', () => {
    beforeEach(() => {
        useGlobal.getState().setSessionToken('test-session-token');
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('requests a bare-origin apiURL without altering the path', async () => {
        useGlobal.getState().setApiURL('https://api.nango.dev');
        const fetchMock = mockFetchOnce();

        await getConnectSession();

        const requestedUrl = fetchMock.mock.calls[0]?.[0] as URL;
        expect(requestedUrl.toString()).toBe('https://api.nango.dev/connect/session');
    });

    it('preserves a self-hosted base path prefix on /connect/session', async () => {
        useGlobal.getState().setApiURL(BASE_PATH_API_URL);
        const fetchMock = mockFetchOnce();

        await getConnectSession();

        const requestedUrl = fetchMock.mock.calls[0]?.[0] as URL;
        expect(requestedUrl.toString()).toBe(`${BASE_PATH_API_URL}/connect/session`);
    });

    it('preserves a self-hosted base path prefix on /integrations', async () => {
        useGlobal.getState().setApiURL(BASE_PATH_API_URL);
        const fetchMock = mockFetchOnce();

        await getIntegrations();

        const requestedUrl = fetchMock.mock.calls[0]?.[0] as URL;
        expect(requestedUrl.toString()).toBe(`${BASE_PATH_API_URL}/integrations`);
    });

    it('preserves a self-hosted base path prefix on parameterized routes (/connect/providers/:provider)', async () => {
        useGlobal.getState().setApiURL(BASE_PATH_API_URL);
        const fetchMock = mockFetchOnce();

        await getProvider({ provider: 'jira' });

        const requestedUrl = fetchMock.mock.calls[0]?.[0] as URL;
        expect(requestedUrl.toString()).toBe(`${BASE_PATH_API_URL}/connect/providers/jira`);
    });

    it('preserves a base path prefix with a trailing slash', async () => {
        useGlobal.getState().setApiURL(`${BASE_PATH_API_URL}/`);
        const fetchMock = mockFetchOnce();

        await getIntegrations();

        const requestedUrl = fetchMock.mock.calls[0]?.[0] as URL;
        expect(requestedUrl.toString()).toBe(`${BASE_PATH_API_URL}/integrations`);
    });
});

// TODO(NAN-8672): remove these tests with the fallback in getProvider().
describe('getProvider fallback to /providers', () => {
    const provider = { name: 'jira', display_name: 'Jira' };

    beforeEach(() => {
        useGlobal.getState().setSessionToken('test-session-token');
        useGlobal.getState().setApiURL(BASE_PATH_API_URL);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    function mockFetchSequence(...responses: Response[]) {
        const fetchMock = vi.fn();
        for (const res of responses) {
            fetchMock.mockResolvedValueOnce(res);
        }
        vi.stubGlobal('fetch', fetchMock);
        return fetchMock;
    }

    const requestedUrls = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.map((call) => (call[0] as URL).toString());

    it('does not fall back when the new endpoint answers', async () => {
        const fetchMock = mockFetchSequence(new Response(JSON.stringify({ data: provider }), { status: 200 }));

        const res = await getProvider({ provider: 'jira' });

        expect(res).toStrictEqual({ data: provider });
        expect(requestedUrls(fetchMock)).toStrictEqual([`${BASE_PATH_API_URL}/connect/providers/jira`]);
    });

    it('falls back when an older server answers with the dashboard HTML', async () => {
        const fetchMock = mockFetchSequence(
            new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } }),
            new Response(JSON.stringify({ data: provider }), { status: 200 })
        );

        const res = await getProvider({ provider: 'jira' });

        expect(res).toStrictEqual({ data: provider });
        expect(requestedUrls(fetchMock)).toStrictEqual([`${BASE_PATH_API_URL}/connect/providers/jira`, `${BASE_PATH_API_URL}/providers/jira`]);
    });

    it('falls back on a 404 that is not an API not_found', async () => {
        const fetchMock = mockFetchSequence(
            new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 }),
            new Response(JSON.stringify({ data: provider }), { status: 200 })
        );

        await getProvider({ provider: 'jira' });

        expect(requestedUrls(fetchMock)).toStrictEqual([`${BASE_PATH_API_URL}/connect/providers/jira`, `${BASE_PATH_API_URL}/providers/jira`]);
    });

    it('does not fall back on an unknown provider', async () => {
        const fetchMock = mockFetchSequence(new Response(JSON.stringify({ error: { code: 'not_found', message: 'Unknown provider foo' } }), { status: 404 }));

        await expect(getProvider({ provider: 'foo' })).rejects.toBeInstanceOf(APIError);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not fall back on other API errors', async () => {
        const fetchMock = mockFetchSequence(new Response(JSON.stringify({ error: { code: 'unknown_connect_session_token' } }), { status: 401 }));

        await expect(getProvider({ provider: 'jira' })).rejects.toBeInstanceOf(APIError);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
