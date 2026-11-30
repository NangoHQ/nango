import { getFlags } from '@nangohq/feature-flags';
import { errorManager } from '@nangohq/shared';
import { getLogger, metrics } from '@nangohq/utils';

import { dek, envs } from '../env.js';
import { readBindingCookies, resolveBindingKey, verifyBindingToken } from '../utils/connectSessionBinding.js';
import { normalizeHeaderTag, SEC_FETCH_SITE_VALUES } from '../utils/secFetch.js';

import type { RequestLocals } from '../utils/express.js';
import type { NextFunction, Request, Response } from 'express';

const logger = getLogger('ConnectSessionBindingMiddleware');

/**
 * Check that a connect-session authenticated browser request comes from the browser the session
 * was issued to. Always measured, only enforced when `connect-session-browser-binding` is on.
 * Must run after a connect session auth middleware.
 */
export async function connectSessionBrowserBinding(req: Request, res: Response<any, Partial<RequestLocals>>, next: NextFunction) {
    const { authType, account, connectSession } = res.locals;
    if (authType !== 'connectSession' || !account || !connectSession) {
        next();
        return;
    }

    const key = resolveBindingKey({ secret: envs.NANGO_CONNECT_SESSION_BINDING_SECRET, dek: dek.get() });
    const received = readBindingCookies(req.headers.cookie);
    const result = !key
        ? 'unavailable'
        : received.length === 0
          ? 'missing'
          : received.some((value) => verifyBindingToken({ key, sessionId: connectSession.id, received: value }))
            ? 'ok'
            : 'mismatch';

    if (result === 'ok') {
        metrics.increment(metrics.Types.AUTH_CONNECT_SESSION_BROWSER_BINDING, 1, { account_id: account.id, result });
        next();
        return;
    }

    const enforced = await getFlags().isConnectSessionBrowserBindingEnabled(account.uuid);
    // `cross-site` = a popup opened from the customer's app, `none` = a link pasted or opened outside any page.
    metrics.increment(metrics.Types.AUTH_CONNECT_SESSION_BROWSER_BINDING, 1, {
        account_id: account.id,
        result,
        enforced: String(enforced),
        sec_fetch_site: normalizeHeaderTag(req.get('sec-fetch-site'), SEC_FETCH_SITE_VALUES)
    });

    if (!enforced) {
        next();
        return;
    }

    if (result === 'unavailable') {
        logger.error('connect-session-browser-binding is enabled but no signing key is configured');
        errorManager.errRes(res, 'connect_session_browser_binding_unavailable');
        return;
    }

    errorManager.errRes(res, 'connect_session_browser_mismatch');
}
