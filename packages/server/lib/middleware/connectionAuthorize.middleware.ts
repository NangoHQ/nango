import { configService, getProvider, productTracking } from '@nangohq/shared';
import { getLogger } from '@nangohq/utils';

import type { RequestLocals } from '../utils/express.js';
import type { AnalyticsEventProperties, AuthModeType, Provider } from '@nangohq/types';
import type { NextFunction, Request, Response } from 'express';

const logger = getLogger('connectionAuthorize');

type VerificationMethod = AnalyticsEventProperties<'connections:connection_authorize'>['verification_method'];

// Only the auth modes the onboarding pipeline adds providers for are tracked.
const UNTRACKED_AUTH_MODES = new Set<string>(['TBA', 'BILL', 'AWS_SIGV4', 'NONE', 'CUSTOM', 'INSTALL_PLUGIN', 'MCP_OAUTH2_GENERIC', 'APP']);

export function isTrackedAuthMode(authMode: string): boolean {
    return !UNTRACKED_AUTH_MODES.has(authMode);
}

export function trackConnectionAuthorize(authMode: AuthModeType) {
    return (req: Request, res: Response<any, Partial<RequestLocals>>, next: NextFunction) => {
        const providerConfigKey = typeof req.params['providerConfigKey'] === 'string' ? req.params['providerConfigKey'] : undefined;
        let errorCode: string | undefined;
        const originalJson = res.json.bind(res);
        res.json = ((body: unknown) => {
            errorCode = errorCodeOf(body);
            return originalJson(body);
        }) as typeof res.json;

        res.on('finish', () => {
            void record({ res, authMode, providerConfigKey, errorCode }).catch((err: unknown) => {
                logger.error('Failed to record connection authorize outcome', { error: err });
            });
        });

        next();
    };
}

async function record({
    res,
    authMode,
    providerConfigKey,
    errorCode
}: {
    res: Response<any, Partial<RequestLocals>>;
    authMode: AuthModeType;
    providerConfigKey: string | undefined;
    errorCode: string | undefined;
}): Promise<void> {
    const outcome = outcomeOf(res, errorCode);
    if (!outcome) {
        return;
    }

    const subject = subjectOf(res, providerConfigKey);
    if (!subject) {
        return;
    }

    const config = subject.providerConfigKey ? await configService.getIntegrationSummary(subject.environment.id, subject.providerConfigKey) : null;
    const provider = config ? getProvider(config.provider) : null;
    const resolvedAuthMode = provider?.auth_mode ?? subject.authMode ?? authMode;
    if (!isTrackedAuthMode(resolvedAuthMode)) {
        return;
    }

    productTracking.track({
        name: 'connections:connection_authorize',
        team: subject.account,
        environment: subject.environment,
        eventProperties: {
            is_success: outcome.isSuccess,
            ...(outcome.errorCode ? { error_code: outcome.errorCode } : {}),
            provider: config?.provider ?? 'unknown',
            auth_mode: resolvedAuthMode,
            http_status: res.statusCode,
            is_connect_session: subject.isConnectSession,
            ...(subject.isReconnect !== undefined ? { is_reconnect: subject.isReconnect } : {}),
            verification_method: verificationMethodOf(provider)
        }
    });
}

function outcomeOf(res: Response<any, Partial<RequestLocals>>, errorCode: string | undefined): { isSuccess: boolean; errorCode?: string } | undefined {
    if (res.locals.authOutcome) {
        return res.locals.authOutcome;
    }
    if (res.statusCode >= 300 && res.statusCode < 400) {
        return undefined;
    }
    const isSuccess = res.statusCode >= 200 && res.statusCode < 300;
    return isSuccess ? { isSuccess } : { isSuccess, errorCode: errorCode ?? (res.statusCode >= 500 ? 'server_error' : 'unknown_error') };
}

function subjectOf(
    res: Response<any, Partial<RequestLocals>>,
    providerConfigKey: string | undefined
):
    | {
          account: NonNullable<RequestLocals['account']>;
          environment: NonNullable<RequestLocals['environment']>;
          providerConfigKey: string | undefined;
          authMode?: AuthModeType;
          isConnectSession: boolean;
          isReconnect?: boolean;
      }
    | undefined {
    const attempt = res.locals.oauthAttempt;
    if (attempt) {
        return {
            account: attempt.account,
            environment: attempt.environment,
            providerConfigKey: attempt.providerConfigKey,
            authMode: attempt.authMode,
            isConnectSession: attempt.isConnectSession
        };
    }

    const { account, environment, connectSession } = res.locals;
    if (!account || !environment) {
        return undefined;
    }
    const isConnectSession = res.locals.authType === 'connectSession';
    return {
        account,
        environment,
        providerConfigKey,
        isConnectSession,
        ...(isConnectSession ? { isReconnect: Boolean(connectSession?.connectionId) } : {})
    };
}

function errorCodeOf(body: unknown): string | undefined {
    if (!body || typeof body !== 'object' || !('error' in body)) {
        return undefined;
    }
    const error = (body as { error?: unknown }).error;
    if (!error || typeof error !== 'object' || !('code' in error)) {
        return undefined;
    }
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' && /^[a-z0-9_]{1,64}$/.test(code) ? code : undefined;
}

export function verificationMethodOf(provider: Provider | null): VerificationMethod {
    if (provider?.credentials_verification_script) {
        return 'script';
    }
    if (provider?.proxy?.verification) {
        return 'endpoint';
    }
    return 'none';
}
