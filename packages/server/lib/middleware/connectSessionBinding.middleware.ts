import { getFlags } from '@nangohq/feature-flags';
import { errorManager } from '@nangohq/shared';
import { getLogger, metrics } from '@nangohq/utils';

import { dek, envs } from '../env.js';
import { CONNECT_SESSION_BINDING_COOKIE, resolveBindingKey, verifyBindingToken } from '../utils/connectSessionBinding.js';

import type { RequestLocals } from '../utils/express.js';
import type { NextFunction, Request, Response } from 'express';

const logger = getLogger('ConnectSessionBindingMiddleware');

/**
 * Enforce that a connect-session authenticated browser request comes from the browser the
 * session was issued to. Must run after a connect session auth middleware and after
 * `cookieParser()`. No-op for other auth types and when the flag is off, so default behaviour
 * is unchanged.
 */
export async function connectSessionBrowserBinding(req: Request, res: Response<any, Partial<RequestLocals>>, next: NextFunction) {
    const { authType, account, connectSession } = res.locals;
    if (authType !== 'connectSession' || !account || !connectSession) {
        next();
        return;
    }

    const enabled = await getFlags().isConnectSessionBrowserBindingEnabled(account.uuid);
    if (!enabled) {
        next();
        return;
    }

    const key = resolveBindingKey({ secret: envs.NANGO_CONNECT_SESSION_BINDING_SECRET, dek: dek.get() });
    if (!key) {
        // Fail closed: the flag asks for binding but the instance cannot sign tokens.
        logger.error('connect-session-browser-binding is enabled but no signing key is configured');
        metrics.increment(metrics.Types.AUTH_CONNECT_SESSION_BROWSER_BINDING, 1, { account_id: account.id, result: 'unavailable' });
        errorManager.errRes(res, 'connect_session_browser_binding_unavailable');
        return;
    }

    const received = (req.cookies as Record<string, string> | undefined)?.[CONNECT_SESSION_BINDING_COOKIE];
    const ok = verifyBindingToken({ key, sessionId: connectSession.id, received });
    metrics.increment(metrics.Types.AUTH_CONNECT_SESSION_BROWSER_BINDING, 1, {
        account_id: account.id,
        result: ok ? 'ok' : received ? 'mismatch' : 'missing'
    });
    if (!ok) {
        errorManager.errRes(res, 'connect_session_browser_mismatch');
        return;
    }

    next();
}
