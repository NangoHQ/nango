// Runtime configuration snapshot. window._env is set by /env.js before the app bundle runs.
// See packages/webapp/src/utils/loadRuntimeEnv.ts and packages/server/lib/controllers/v1/getEnvJs.ts.

import { resolveDashboardApiUrl } from './resolveDashboardApiUrl';

const DEFAULT_LOGS_RETENTION_DAYS = 15;

export const globalEnv = {
    ...window._env,
    // env.js is cached for an hour, so a new bundle can load an older env.js without this field.
    logsRetentionDays: (window._env.logsRetentionDays as number | undefined) ?? DEFAULT_LOGS_RETENTION_DAYS,
    dashboardApiUrl: resolveDashboardApiUrl(window._env.dashboardApiUrl, window.location.origin, window._env.apiUrl)
};
