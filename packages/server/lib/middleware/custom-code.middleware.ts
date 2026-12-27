import { canUseCustomCode, customCodeNotEnabledError } from '../utils/customCode.js';

import type { RequestLocals } from '../utils/express.js';
import type { ApiError } from '@nangohq/types';
import type { NextFunction, Request, Response } from 'express';

export function requireCustomCode(_req: Request, res: Response<ApiError<'custom_code_not_enabled'>, Partial<RequestLocals>>, next: NextFunction): void {
    if (!canUseCustomCode(res.locals.plan)) {
        res.status(403).send({ error: customCodeNotEnabledError });
        return;
    }

    next();
}
