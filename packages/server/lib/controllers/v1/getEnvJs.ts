import { licensePublicKey } from '@nangohq/license';
import { envs } from '@nangohq/logs';
import {
    basePublicUrl,
    baseUrl,
    connectUrl,
    dashboardApiUrl,
    env,
    flagHasAuth,
    flagHasManagedAuth,
    flagHasPlan,
    flagHasScripts,
    flagHasSlack,
    flags,
    isCloud,
    isEnterprise,
    isHosted
} from '@nangohq/utils';

import type { WindowEnv } from '@nangohq/types';
import type { RequestHandler } from 'express';

export const getEnvJs: RequestHandler = (_, res) => {
    const configObject: WindowEnv = {
        apiUrl: baseUrl,
        dashboardApiUrl,
        oauthServerUrl: envs.NANGO_OAUTH_SERVER_BASE_URL,
        publicUrl: basePublicUrl,
        connectUrl: connectUrl,
        gitHash: envs.GIT_HASH,
        environment: env,
        publicSentryKey: envs.PUBLIC_SENTRY_KEY || '',
        publicPosthogKey: envs.PUBLIC_POSTHOG_KEY || '',
        publicPosthogHost: envs.PUBLIC_POSTHOG_HOST || '',
        publicLogoDevKey: envs.PUBLIC_LOGODEV_KEY || '',
        publicStripeKey: envs.PUBLIC_STRIPE_KEY || '',
        publicPlainAppId: envs.PLAIN_APP_ID || '',
        publicAwsWafUrl: envs.PUBLIC_AWS_WAF_URL || '',
        isCloud,
        isHosted,
        isEnterprise,
        isManaged: Boolean(licensePublicKey),
        logsRetentionDays: envs.NANGO_LOGS_ES_RETENTION_DAYS,
        auditRetentionDays: envs.NANGO_AUDIT_POSTGRES_RETENTION_DAYS,
        features: {
            logs: envs.NANGO_LOGS_ENABLED,
            scripts: flagHasScripts,
            auth: flagHasAuth,
            allowSignup: envs.AUTH_ALLOW_SIGNUP,
            managedAuth: flagHasManagedAuth,
            gettingStarted: true,
            slack: flagHasSlack,
            plan: flagHasPlan,
            authRoles: flags.hasAuthRoles,
            mfa: flags.hasMFA
        }
    };
    res.setHeader('content-type', 'text/javascript');
    res.set('Cache-Control', 'public, max-age=3600');
    res.send(`window._env = ${JSON.stringify(configObject, null, 2)};`);
};
