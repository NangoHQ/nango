import tracer from 'dd-trace';
import * as z from 'zod';

import { basePublicUrl, getLogger } from '@nangohq/utils';

import { getWorkOSClient } from '../../../../clients/workos.client.js';
import { envs } from '../../../../env.js';
import { asyncWrapper } from '../../../../utils/asyncWrapper.js';
import { consumeManagedAuthLogin, finalizeManagedAuthentication, getManagedAuthEmailVerificationFromError, setManagedAuthEmailVerification } from './auth.js';

import type { GetManagedCallback } from '@nangohq/types';

const logger = getLogger('Server.AuthManaged');

const validation = z
    .object({
        code: z.string().min(1).max(255),
        state: z.string().optional()
    })
    .strict();

export const getManagedCallback = asyncWrapper<GetManagedCallback>(async (req, res) => {
    const val = validation.safeParse(req.query);
    if (!val.success) {
        logger.error('Invalid payload received from WorkOS');
        res.redirect(`${basePublicUrl}/signin?error=sso_session_expired`);
        return;
    }

    const query: GetManagedCallback['Querystring'] = val.data;
    const sessionExpiredUrl = `${basePublicUrl}/signin?error=sso_session_expired`;

    // No state means an IdP-initiated SSO login, which no browser session started.
    const continuation = query.state ? consumeManagedAuthLogin(req, query.state) : null;
    if (query.state && !continuation) {
        res.redirect(sessionExpiredUrl);
        return;
    }

    const workos = getWorkOSClient();

    // Check the request against WorkOS
    let authorizedUser;
    let organizationId;
    try {
        const authResponse = await workos.userManagement.authenticateWithCode({
            clientId: envs.WORKOS_CLIENT_ID || '',
            code: query.code
        });
        authorizedUser = authResponse.user;
        organizationId = authResponse.organizationId;
    } catch (err) {
        const isInvalidGrant = err instanceof Error && (err as { error?: string }).error === 'invalid_grant';
        if (isInvalidGrant) {
            res.redirect(sessionExpiredUrl);
            return;
        }

        const verification = getManagedAuthEmailVerificationFromError(err);
        if (verification) {
            if (!continuation) {
                res.redirect(sessionExpiredUrl);
                return;
            }
            const span = tracer.scope().active();
            if (span) {
                span.setTag('workos.flow', 'email_verification');
            }
            await setManagedAuthEmailVerification(req, verification, continuation);
            res.redirect(`${basePublicUrl}/signin/verify`);
            return;
        }

        const workosErr = err as {
            rawData?: {
                code?: string;
                message?: string;
                pending_authentication_token?: string;
                email?: string;
                email_verification_id?: string;
            };
            requestID?: string;
        };
        const span = tracer.scope().active();
        if (span) {
            if (workosErr.requestID) {
                span.setTag('workos.request_id', workosErr.requestID);
            }
            if (workosErr.rawData) {
                span.setTag('workos.error_code', workosErr.rawData.code);
                span.setTag('workos.error_message', workosErr.rawData.message);
            }
        }

        throw err;
    }

    if (!continuation) {
        if (!organizationId) {
            res.redirect(sessionExpiredUrl);
            return;
        }

        // A user click restarts the login, so a silent IdP cannot sign this browser into an attacker's org.
        res.redirect(`${basePublicUrl}/signin?sso_organization=${encodeURIComponent(organizationId)}`);
        return;
    }

    await finalizeManagedAuthentication({
        req,
        res,
        authorizedUser,
        organizationId,
        workos,
        continuation,
        responseMode: 'redirect'
    });
});
