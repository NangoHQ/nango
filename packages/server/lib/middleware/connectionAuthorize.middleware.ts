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

export function trackConnectionAuthorize(authMode?: AuthModeType) {
    return (req: Request, res: Response<any, Partial<RequestLocals>>, next: NextFunction) => {
        let errorCode: string | undefined;
        const originalJson = res.json.bind(res);
        res.json = ((body: unknown) => {
            errorCode = errorCodeOf(body);
            return originalJson(body);
        }) as typeof res.json;

        res.on('finish', () => {
            void record({ req, res, authMode, errorCode }).catch((err: unknown) => {
                logger.error('Failed to record connection authorize outcome', { error: err });
            });
        });

        next();
    };
}

async function record({
    req,
    res,
    authMode,
    errorCode
}: {
    req: Request;
    res: Response<any, Partial<RequestLocals>>;
    authMode: AuthModeType | undefined;
    errorCode: string | undefined;
}): Promise<void> {
    const outcome = outcomeOf(res, errorCode);
    if (!outcome) {
        return;
    }

    const subject = subjectOf(req, res);
    if (!subject) {
        return;
    }

    const config = subject.providerConfigKey ? await configService.getProviderConfig(subject.providerConfigKey, subject.environment.id) : null;
    const provider = config ? getProvider(config.provider) : null;
    const resolvedAuthMode = provider?.auth_mode ?? subject.authMode ?? authMode ?? 'unknown';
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
    req: Request,
    res: Response<any, Partial<RequestLocals>>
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
    return {
        account,
        environment,
        providerConfigKey: providerConfigKeyOf(req),
        isConnectSession: res.locals.authType === 'connectSession',
        isReconnect: Boolean(connectSession?.connectionId)
    };
}

function providerConfigKeyOf(req: Request): string | undefined {
    if (typeof req.params['providerConfigKey'] === 'string') {
        return req.params['providerConfigKey'];
    }
    const body: unknown = req.body;
    if (body && typeof body === 'object' && 'provider_config_key' in body && typeof body.provider_config_key === 'string') {
        return body.provider_config_key;
    }
    return undefined;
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
    return typeof code === 'string' ? code : undefined;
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
