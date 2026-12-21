// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    });

    it('removes session and Plain chat data and keeps preferences', async () => {
        localStorage.setItem(LocalStorageKeys.UserEmail, JSON.stringify('user@example.com'));
        localStorage.setItem('plain:session', JSON.stringify({ sessionToken: 'token', email: 'user@example.com' }));
        localStorage.setItem('plain:unread-engagement', '1');
        localStorage.setItem(LocalStorageKeys.Theme, JSON.stringify('dark'));
        localStorage.setItem(LocalStorageKeys.IntegrationSetupGuideDismissed, 'true');

        await signout();

        expect(Object.keys(localStorage).sort()).toStrictEqual([LocalStorageKeys.IntegrationSetupGuideDismissed, LocalStorageKeys.Theme].sort());
    });
});
