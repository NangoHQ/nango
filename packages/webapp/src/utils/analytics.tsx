import posthog from 'posthog-js';
import { usePostHog } from 'posthog-js/react';
import { useEffect } from 'react';

import { globalEnv } from './env';

import type { AccountGroupProperties, AnalyticsEventNameFor, AnalyticsEventPropertiesArgs, ApiUser, GetMeta } from '@nangohq/types';

/** Uses the `posthog` singleton so it works outside React components too. */
export function track<E extends AnalyticsEventNameFor<'app'>>(event: E, ...[properties]: AnalyticsEventPropertiesArgs<E>) {
    posthog?.capture(event, { ...properties, surface: 'app' });
}

export function analyticsSessionHeaders(url: URL): Record<string, string> {
    // The OAuth issuer can share this origin. Its CORS policy rejects this header, so check the path too.
    if (url.origin !== new URL(globalEnv.dashboardApiUrl).origin || !url.pathname.startsWith('/api/v1/')) {
        return {};
    }
    const sessionId = posthog?.get_session_id();
    return sessionId ? { 'X-Nango-Analytics-Session-Id': sessionId } : {};
}

// Every group() call with properties sends a $groupidentify event, and useAnalytics identifies on each render.
let sentAccountGroup: string | undefined;

export function useAnalyticsIdentify() {
    const posthog = usePostHog();

    return (user: ApiUser, accountGroup?: AccountGroupProperties) => {
        // Must match the distinct id the server sends for this user, or PostHog counts one person twice.
        posthog?.identify(String(user.id), {
            email: user.email,
            name: user.name,
            userId: user.id,
            accountId: user.accountId
        });

        const group = JSON.stringify([user.accountId, accountGroup]);
        const isNewGroup = accountGroup !== undefined && group !== sentAccountGroup;
        posthog?.group('company', `${user.accountId}`, isNewGroup ? accountGroup : undefined);
        if (isNewGroup) {
            sentAccountGroup = group;
        }
    };
}

// Opt-out persists in the browser. That keeps capturing off through the reload that starts an impersonation.
export function stopAnalytics() {
    posthog?.opt_out_capturing();
}

function resumeAnalytics() {
    if (posthog?.has_opted_out_capturing()) {
        posthog.opt_in_capturing({ captureEventName: false });
    }
}

export function isSessionRecordingAllowed({
    user,
    loadingUser,
    userErrorCode,
    meta
}: {
    user: ApiUser | undefined;
    loadingUser: boolean;
    userErrorCode: string | undefined;
    meta: GetMeta['Success']['data'] | undefined;
}): boolean | undefined {
    if (loadingUser) {
        return undefined;
    }
    // Only a 401 proves the visitor is signed out. Any other failure may hide a signed-in BAA account.
    if (!user) {
        return userErrorCode === 'unauthorized';
    }
    // A recording already running from the sign-in page must stop until /meta rules out a BAA account.
    if (!meta) {
        return false;
    }
    return meta.hasBaa === false && !meta.debugMode;
}

export function useAnalytics(input: Parameters<typeof isSessionRecordingAllowed>[0]) {
    const { user, meta } = input;
    const identify = useAnalyticsIdentify();
    const recording = isSessionRecordingAllowed(input);

    // Keep this effect before the recording one. PostHog drops identify and recording while the browser is opted out.
    useEffect(() => {
        if (!user || !meta) {
            return;
        }
        if (meta.debugMode) {
            stopAnalytics();
            return;
        }
        resumeAnalytics();
        identify(user, meta.accountGroup);
    }, [user, meta, identify]);

    useEffect(() => {
        if (recording === undefined) {
            return;
        }
        if (recording) {
            posthog?.startSessionRecording();
        } else {
            posthog?.stopSessionRecording();
        }
    }, [recording]);
}

export function resetAnalytics() {
    sentAccountGroup = undefined;
    // `true` also regenerates the device ID, which PostHog otherwise keeps set to the signed-in user.
    posthog?.reset(true);
}
