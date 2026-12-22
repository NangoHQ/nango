import { userQueryKey } from '../hooks/useUser';
import { queryClient } from '../store';
import { clearAgentPlaygroundChats } from '../store/agentPlaygroundChat';
import { resetPlayground } from '../store/playground';
import storage, { LocalStorageKeys } from '../utils/local-storage';
import { resetAnalytics, useAnalyticsIdentify } from './analytics';
import { apiFetch } from './api';
import { signinPathWithNext } from './routes';

import type { ApiUser } from '@nangohq/types';

export function useSignin() {
    const analyticsIdentify = useAnalyticsIdentify();

    return (user: ApiUser) => {
        storage.setItem(LocalStorageKeys.UserEmail, user.email);
        storage.setItem(LocalStorageKeys.UserName, user.name);
        storage.setItem(LocalStorageKeys.UserId, user.id);
        storage.setItem(LocalStorageKeys.AccountId, user.accountId);

        analyticsIdentify(user);
    };
}

let signingOut = false;

// Keep this callable outside React: the query client's 401 handler has no component to call a hook from.
export async function signout({ expired = false }: { expired?: boolean } = {}) {
    // No user loaded in this tab means a signed-out visitor, not an expiry.
    if (expired && !queryClient.getQueryData(userQueryKey)) {
        return;
    }

    // Every query on the page fails with the same 401. Without this, each one logs out and redirects.
    if (signingOut) {
        return;
    }
    signingOut = true;

    // Read before the first await. Once the queries clear, PrivateRoute can move the page to /signin.
    const target = expired ? signinPathWithNext(window.location, { expired: true }) : '/signin';

    storage.clearSession();
    resetPlayground(); // playground selections belong to the session's account/env
    clearAgentPlaygroundChats();
    resetAnalytics();

    try {
        await apiFetch('/api/v1/account/logout', { method: 'POST' });
    } catch {
        // The user still has to reach the signin page when the logout request fails.
    }

    await queryClient.cancelQueries();
    queryClient.clear();

    // Last, because the chat widget keeps running until the reload and can write its state back.
    clearPlainChatStorage();

    // force a full reload to ensure all state is cleared
    window.location.href = target;
}

// The Plain chat widget keeps its session in localStorage and unsent drafts in sessionStorage, all under `plain:*` keys.
function clearPlainChatStorage() {
    for (const store of [localStorage, sessionStorage]) {
        const keys = Object.keys(store).filter((key) => key.startsWith('plain:'));
        for (const key of keys) {
            store.removeItem(key);
        }
    }
}

export function useSignout() {
    return signout;
}
