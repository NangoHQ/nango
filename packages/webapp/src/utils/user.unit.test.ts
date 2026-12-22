// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiFetch } from './api';
import { LocalStorageKeys } from './local-storage';
import { signout } from './user';

vi.mock('../hooks/useUser', () => ({ userQueryKey: ['user'] }));
vi.mock('../store', () => ({ queryClient: { getQueryData: vi.fn(), cancelQueries: vi.fn(), clear: vi.fn() } }));
vi.mock('../store/agentPlaygroundChat', () => ({ clearAgentPlaygroundChats: vi.fn() }));
vi.mock('../store/playground', () => ({ resetPlayground: vi.fn() }));
vi.mock('./analytics', () => ({ resetAnalytics: vi.fn(), useAnalyticsIdentify: vi.fn() }));
vi.mock('./api', () => ({ apiFetch: vi.fn() }));
vi.mock('./routes', () => ({ signinPathWithNext: vi.fn() }));

describe('signout', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    it('removes session and Plain chat data and keeps preferences', async () => {
        localStorage.setItem(LocalStorageKeys.UserEmail, JSON.stringify('user@example.com'));
        localStorage.setItem('plain:session', JSON.stringify({ sessionToken: 'token', email: 'user@example.com' }));
        localStorage.setItem('plain:unread-engagement', '1');
        sessionStorage.setItem('plain:draft:1', JSON.stringify({ email: 'user@example.com', text: 'unsent question' }));
        sessionStorage.setItem('other', '1');
        localStorage.setItem(LocalStorageKeys.Theme, JSON.stringify('dark'));
        localStorage.setItem(LocalStorageKeys.IntegrationSetupGuideDismissed, 'true');

        // The widget is still running during the logout request and can write its state back.
        vi.mocked(apiFetch).mockImplementationOnce(() => {
            localStorage.setItem('plain:session', JSON.stringify({ sessionToken: 'token' }));
            return Promise.resolve(new Response());
        });

        await signout();

        expect(Object.keys(localStorage).sort()).toStrictEqual([LocalStorageKeys.IntegrationSetupGuideDismissed, LocalStorageKeys.Theme].sort());
        expect(Object.keys(sessionStorage)).toStrictEqual(['other']);
    });
});
