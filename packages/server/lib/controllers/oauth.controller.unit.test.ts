import { afterEach, describe, expect, it, vi } from 'vitest';

import * as featureFlags from '@nangohq/feature-flags';
import { logContextGetter } from '@nangohq/logs';
import { accountService, configService } from '@nangohq/shared';
import { basePublicUrl } from '@nangohq/utils';

import publisher from '../clients/publisher.client.js';
import oAuthSessionService from '../services/oauth-session.service.js';
import oauthController from './oauth.controller.js';

import type { OAuthSession } from '@nangohq/types';
import type { Request, Response } from 'express';

vi.mock('@nangohq/shared', async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();
    return { ...actual, getProvider: vi.fn(() => ({ auth_mode: 'OAUTH2' })) };
});

describe('OAuthController.oauthCallback', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('redirects to a fixed internal URL, ignoring an attacker-controlled Referer, when installation completes without state', async () => {
        const redirect = vi.fn();
        const req = {
            query: { installation_id: 'install-1', setup_action: 'install' },
            get: vi.fn((header: string) => (header.toLowerCase() === 'referer' ? 'https://evil.example.com/phish' : undefined)),
            headers: { referer: 'https://evil.example.com/phish' }
        } as unknown as Request;
        const res = { redirect } as unknown as Response;

        await oauthController.oauthCallback(req, res, vi.fn());

        expect(redirect).toHaveBeenCalledWith(basePublicUrl);
        expect(redirect).not.toHaveBeenCalledWith(expect.stringContaining('evil.example.com'));
    });

    describe('state cookie enforcement', () => {
        async function callbackWithoutStateCookie({
            stateCookieEnforced,
            bindingEnabled,
            connectSessionId
        }: {
            stateCookieEnforced: boolean;
            bindingEnabled: boolean;
            connectSessionId: number | null;
        }) {
            const session = {
                id: 'state-1',
                providerConfigKey: 'google',
                provider: 'google',
                environmentId: 1,
                authMode: 'OAUTH2',
                connectionId: 'conn-1',
                connectSessionId,
                activityLogId: 'log-1'
            } as unknown as OAuthSession;

            vi.spyOn(oAuthSessionService, 'findById').mockResolvedValue(session);
            vi.spyOn(oAuthSessionService, 'delete').mockResolvedValue(undefined as never);
            vi.spyOn(accountService, 'getAccountContext').mockResolvedValue({ account: { id: 1, uuid: 'account-uuid' }, environment: { id: 1 } } as never);
            vi.spyOn(configService, 'getProviderConfig').mockResolvedValue({ id: 1, unique_key: 'google', provider: 'google' } as never);
            const logCtx = { debug: vi.fn(), info: vi.fn(), error: vi.fn(), failed: vi.fn(), enrichOperation: vi.fn() };
            vi.spyOn(logContextGetter, 'get').mockReturnValue(logCtx as never);
            vi.spyOn(featureFlags, 'getFlags').mockReturnValue({
                isOAuthStateCookieEnforced: () => Promise.resolve(stateCookieEnforced),
                isConnectSessionBrowserBindingEnabled: () => Promise.resolve(bindingEnabled)
            } as unknown as featureFlags.Flags);
            const notifyErr = vi.spyOn(publisher, 'notifyErr').mockResolvedValue(undefined as never);
            const oauth2Callback = vi.spyOn(oauthController as unknown as { oauth2Callback: () => Promise<void> }, 'oauth2Callback').mockResolvedValue();

            const req = { query: { state: 'state-1' }, cookies: {}, get: () => undefined } as unknown as Request;
            await oauthController.oauthCallback(req, { locals: {} } as unknown as Response, vi.fn());

            return { notifyErr, oauth2Callback };
        }

        it('rejects a connect session callback without the cookie when binding is on, even with the state cookie flag off', async () => {
            const { notifyErr, oauth2Callback } = await callbackWithoutStateCookie({ stateCookieEnforced: false, bindingEnabled: true, connectSessionId: 7 });
            expect(notifyErr).toHaveBeenCalledWith(expect.anything(), undefined, 'google', 'conn-1', expect.objectContaining({ type: 'state_cookie_err' }));
            expect(oauth2Callback).not.toHaveBeenCalled();
        });

        it('does not enforce on flows that did not start from a connect session when only binding is on', async () => {
            const { notifyErr, oauth2Callback } = await callbackWithoutStateCookie({
                stateCookieEnforced: false,
                bindingEnabled: true,
                connectSessionId: null
            });
            expect(notifyErr).not.toHaveBeenCalled();
            expect(oauth2Callback).toHaveBeenCalled();
        });

        it('lets the callback through when neither flag is on', async () => {
            const { notifyErr, oauth2Callback } = await callbackWithoutStateCookie({ stateCookieEnforced: false, bindingEnabled: false, connectSessionId: 7 });
            expect(notifyErr).not.toHaveBeenCalled();
            expect(oauth2Callback).toHaveBeenCalled();
        });
    });
});
