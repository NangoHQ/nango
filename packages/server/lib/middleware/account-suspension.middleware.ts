import { errorManager } from '@nangohq/shared';

import type { RequestLocals } from '../utils/express.js';
import type { NextFunction, Request, Response } from 'express';

/** Runs after an auth middleware has set `res.locals.account`. */
export function rejectSuspendedAccount(req: Request, res: Response<any, Partial<RequestLocals>>, next: NextFunction) {
    const isImpersonated = res.locals.authType === 'session' && Boolean(req.session?.impersonatedBy);
    if (res.locals.account?.suspended_at && !isImpersonated) {
        errorManager.errRes(res, 'account_suspended');
        return;
    }
    next();
}
