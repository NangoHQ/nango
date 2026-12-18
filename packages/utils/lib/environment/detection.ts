import * as z from 'zod';

import { localhostUrl, NodeEnv } from './constants.js';

export const baseUrl = process.env['NANGO_SERVER_URL'] || localhostUrl;
export const basePublicUrl = process.env['NANGO_PUBLIC_SERVER_URL'] || baseUrl;
export const dashboardApiUrl = process.env['NANGO_DASHBOARD_API_URL'] || baseUrl;
export const connectUrl = process.env['NANGO_PUBLIC_CONNECT_URL'] || 'http://localhost:3009';

export const isDocker = process.env['SERVER_RUN_MODE'] === 'DOCKERIZED';
export const isStaging = process.env['NODE_ENV'] === NodeEnv.Staging;
export const isProd = process.env['NODE_ENV'] === NodeEnv.Prod;
export const isCloud = process.env['NANGO_CLOUD']?.toLowerCase() === 'true';
export const isEnterprise = process.env['NANGO_ENTERPRISE']?.toLowerCase() === 'true';
export const isLocal = !isCloud && !isEnterprise && !isDocker && (process.env['NODE_ENV'] === NodeEnv.Dev || !process.env['NODE_ENV']);
// Unlocks the dashboard auth bypass (testAuth), so it must never follow an ambient variable such as CI.
export const isTest = process.env['VITEST'] === 'true';
export const isBasicAuthEnabled = !isCloud && process.env['NANGO_DASHBOARD_USERNAME'] && process.env['NANGO_DASHBOARD_PASSWORD'];
export const isHosted = !isCloud && !isLocal && !isEnterprise;
export const useLambda = isCloud && process.env['LAMBDA_ENABLED']?.toLowerCase() === 'true';
export const useLambdaKeepWarm = useLambda && process.env['LAMBDA_KEEP_WARM_ENABLED']?.toLowerCase() === 'true';

export const env = isStaging ? NodeEnv.Staging : isProd ? NodeEnv.Prod : NodeEnv.Dev;

export const useS3 = Boolean(
    (process.env['AWS_INTEGRATIONS_REGION'] && process.env['AWS_INTEGRATIONS_BUCKET_NAME']) || (process.env['AWS_REGION'] && process.env['AWS_BUCKET_NAME'])
);
export const useGcs = Boolean(process.env['GCS_INTEGRATIONS_BUCKET_NAME']);
export const useAzure = Boolean(process.env['AZURE_INTEGRATIONS_ACCOUNT_NAME'] && process.env['AZURE_INTEGRATIONS_CONTAINER_NAME']);
export const useRemoteStorage = useS3 || useGcs || useAzure;
export const integrationFilesAreRemote = isEnterprise && useRemoteStorage;

export const flagHasScripts = isLocal || isEnterprise || isCloud || isTest;
export const flagHasAuth = process.env['FLAG_AUTH_ENABLED'] !== 'false';
export const flagHasManagedAuth =
    process.env['FLAG_MANAGED_AUTH_ENABLED'] === 'true' && Boolean(process.env['WORKOS_API_KEY'] && process.env['WORKOS_CLIENT_ID']);
export const flagHasAPIRateLimit = process.env['FLAG_API_RATE_LIMIT_ENABLED'] !== 'false';
export const flagHasBigQuery = process.env['FLAG_BIG_QUERY_EXPORT_ENABLED'] === 'true';
export const flagHasSlack = !isHosted;
export const flagHasPlan = process.env['FLAG_PLAN_ENABLED'] === 'true';
export const flagHasUsage = process.env['FLAG_USAGE_ENABLED'] === 'true';
export const flagEnforceCLIVersion = process.env['FLAG_ENFORCE_CLI_VERSION'] === 'true';
// It's an object because we want to be able to mock it in tests
export const flags = {
    hasAdminCapabilities: Boolean(process.env['NANGO_ADMIN_UUID']),
    hasAuthRoles: process.env['FLAG_AUTH_ROLES_ENABLED'] === 'true',
    hasAuditTrail: process.env['FLAG_AUDIT_TRAIL_ENABLED'] === 'true',
    hasMFA: !isHosted || isTest,
    hasPaidFeaturesWithoutPlan: !isHosted || isTest,
    hasHostedTelemetry: !isCloud && (z.stringbool().safeParse(process.env['FLAG_HOSTED_TELEMETRY_ENABLED']).data ?? true),
    hasHostedTelemetryUpload: !isCloud && (z.stringbool().safeParse(process.env['FLAG_HOSTED_TELEMETRY_UPLOAD_ENABLED']).data ?? false),
    hasHostedTelemetryConnections: !isCloud && (z.stringbool().safeParse(process.env['FLAG_HOSTED_TELEMETRY_CONNECTIONS_ENABLED']).data ?? true),
    hasHostedTelemetryBillableConnections:
        !isCloud && (z.stringbool().safeParse(process.env['FLAG_HOSTED_TELEMETRY_BILLABLE_CONNECTIONS_ENABLED']).data ?? true)
};
