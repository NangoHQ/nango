import { resolveEnvironment } from '../authz/middleware.js';
import authMiddleware from './access.middleware.js';
import { rejectSuspendedAccount } from './account-suspension.middleware.js';
import { egressMeterMiddleware } from './egress-meter.middleware.js';
import { rateLimiterMiddleware } from './ratelimit.middleware.js';

import type { RequestHandler } from 'express';

const afterAuth: RequestHandler[] = [rateLimiterMiddleware, rejectSuspendedAccount, egressMeterMiddleware];

export const apiAuth: RequestHandler[] = [authMiddleware.secretKeyAuth.bind(authMiddleware), ...afterAuth];

/** Secret-key auth plus environment resolution. */
export const envAuth: RequestHandler[] = [...apiAuth, resolveEnvironment];

/** Rate limit, suspension check, egress metering, and environment resolution. Task-token routes run this after their own auth. */
export const afterCredentialAuth: RequestHandler[] = [...afterAuth, resolveEnvironment];
