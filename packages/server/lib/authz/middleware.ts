import * as z from 'zod';

import { ScopeRequiresEnvironmentError } from '@nangohq/authz';
import { environmentService, errorManager, ErrorSourceEnum, LogActionEnum } from '@nangohq/shared';

import { MissingPrincipalError, principalCan } from './principal.js';

import type { RequestLocals } from '../utils/express.js';
import type { Scope } from '@nangohq/authz';
import type { ApiError } from '@nangohq/types';
import type { NextFunction, Request, Response } from 'express';

function insufficientScopeMessage(scopes: readonly Scope[]): string {
    if (scopes.length === 1) {
        return `Insufficient scope. Required: ${scopes[0]}`;
    }
    return `Insufficient scope. Required one of: ${scopes.join(' or ')}`;
}

export function can(scope: Scope, ...or: Scope[]) {
    const scopes = [scope, ...or];
    return (req: Request, res: Response<unknown, Partial<RequestLocals>>, next: NextFunction): void => {
        try {
            for (const required of scopes) {
                if (principalCan(res.locals, required)) {
                    next();
                    return;
                }
            }
        } catch (err) {
            if (err instanceof ScopeRequiresEnvironmentError) {
                res.status(400).json({ error: { code: 'missing_environment' } });
                return;
            }
            if (err instanceof MissingPrincipalError) {
                errorManager.report(err, {
                    source: ErrorSourceEnum.PLATFORM,
                    operation: LogActionEnum.INTERNAL_AUTHORIZATION,
                    ...(res.locals['account'] ? { accountId: res.locals['account'].id } : {}),
                    ...(res.locals['environment'] ? { environmentId: res.locals['environment'].id } : {}),
                    metadata: {
                        requiredScope: err.scope,
                        route: req.path
                    }
                });
                res.status(500).json({ error: { code: 'missing_principal' } });
                return;
            }
            throw err;
        }

        res.status(403).json({ error: { code: 'forbidden', message: insufficientScopeMessage(scopes) } });
    };
}

/**
 * Sets the environment in `:environmentUuid` as the one environment scopes are checked against.
 * Keys tied to a single environment already have theirs set by auth, so the path must name that one.
 * Other callers, like account keys, have none yet, so it's loaded from the path.
 */
export async function resolveEnvironmentFromPath(
    req: Request<{ environmentUuid?: string }>,
    res: Response<ApiError<'not_found'>, Partial<RequestLocals>>,
    next: NextFunction
): Promise<void> {
    const sendNotFound = () => res.status(404).json({ error: { code: 'not_found', message: 'Environment not found' } });

    const environmentUuid = z.uuid().safeParse(req.params.environmentUuid);
    if (!environmentUuid.success) {
        sendNotFound();
        return;
    }

    const current = res.locals.environment;
    if (current) {
        if (current.uuid !== environmentUuid.data.toLowerCase()) {
            sendNotFound();
            return;
        }
        next();
        return;
    }

    const account = res.locals.account;
    const environment = account ? await environmentService.getByUuidWithoutSecrets(environmentUuid.data, account.id) : null;
    if (!environment) {
        sendNotFound();
        return;
    }

    res.locals.environment = environment;
    next();
}

export function resolveEnvironment(_req: Request, res: Response, next: NextFunction): void {
    // Keys with access to a single-env will already have an environment in the locals.
    if ((res.locals as Partial<RequestLocals>).environment) {
        next();
        return;
    }

    // TODO: resolve a client-supplied env (eg. through a `x-nango-environment` header)
    next();
}
