import { errorManager } from '@nangohq/shared';

import type { RequestLocals } from '../utils/express.js';
import type { NextFunction, Request, Response } from 'express';

/** Runs after an auth middleware has set `res.locals.account`. */
export function rejectSuspendedAccount(req: Request, res: Response<any, Partial<RequestLocals>>, next: NextFunction) {
    if (res.locals.account?.suspended_at && !req.session?.impersonatedBy) {
        errorManager.errRes(res, 'account_suspended');
        return;
    }
    next();
}
