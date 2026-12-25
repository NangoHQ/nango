import { generateKeyPairSync } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createCredentials } from './githubApp.js';
import * as jwtClient from './jwt.js';

import type { DBConnectionDecrypted, IntegrationConfig, ProviderGithubApp } from '@nangohq/types';

vi.mock('./jwt.js', async (importOriginal) => {
    const original = await importOriginal<typeof jwtClient>();
    return { ...original, createCredentialsFromURL: vi.fn() };
});

const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' }
});

const provider = {
    display_name: 'GitHub App',
    auth_mode: 'APP',
    token_url: 'https://api.github.com/app/installations/${connectionConfig.installation_id}/access_tokens',
    docs: ''
} as unknown as ProviderGithubApp;

function getIntegration(sharedCredentialsId: number | null): IntegrationConfig {
    return {
        unique_key: 'github-app',
        provider: 'github-app',
        oauth_client_id: '12345',
        oauth_client_secret: Buffer.from(privateKey).toString('base64'),
        environment_id: 1,
        shared_credentials_id: sharedCredentialsId
    } as IntegrationConfig;
}

const connectionConfig = { installation_id: '987', app_id: '12345' };

describe('github app createCredentials', () => {
    beforeEach(() => {
        vi.mocked(jwtClient.createCredentialsFromURL).mockReset();
        vi.mocked(jwtClient.createCredentialsFromURL).mockResolvedValue({
            isErr: () => false,
            isOk: () => true,
            value: { tokenResponse: { token: 'ghs_installation', expires_at: '2030-01-01T00:00:00Z' }, jwtToken: 'app.jwt.token' }
        } as unknown as Awaited<ReturnType<typeof jwtClient.createCredentialsFromURL>>);
    });

    it('returns the app JWT for a customer-owned app', async () => {
        const res = await createCredentials({ provider, integration: getIntegration(null), connectionConfig });

        expect(res.isOk()).toBe(true);
        expect(res.unwrap().access_token).toBe('ghs_installation');
        expect(res.unwrap().jwtToken).toBe('app.jwt.token');
    });

    it('returns only the installation token for the Nango-managed app', async () => {
        const res = await createCredentials({ provider, integration: getIntegration(29), connectionConfig });

        expect(res.isOk()).toBe(true);
        expect(res.unwrap().access_token).toBe('ghs_installation');
        expect(res.unwrap()).not.toHaveProperty('jwtToken');
    });

    it('refreshes the installation token when a JWT refresh is requested on the Nango-managed app', async () => {
        const connection = {
            credentials: { type: 'APP', access_token: 'ghs_old', expires_at: new Date('2030-01-01'), raw: {} },
            connection_config: connectionConfig
        } as unknown as DBConnectionDecrypted;

        const res = await createCredentials({
            connection,
            provider,
            integration: getIntegration(29),
            connectionConfig,
            refreshGithubAppJwtToken: true
        });

        expect(res.isOk()).toBe(true);
        expect(jwtClient.createCredentialsFromURL).toHaveBeenCalledTimes(1);
        expect(res.unwrap().access_token).toBe('ghs_installation');
        expect(res.unwrap()).not.toHaveProperty('jwtToken');
    });

    it('returns a fresh JWT on request for a customer-owned app', async () => {
        const connection = {
            credentials: { type: 'APP', access_token: 'ghs_old', expires_at: new Date('2030-01-01'), raw: {} },
            connection_config: connectionConfig
        } as unknown as DBConnectionDecrypted;

        const res = await createCredentials({
            connection,
            provider,
            integration: getIntegration(null),
            connectionConfig,
            refreshGithubAppJwtToken: true
        });

        expect(res.isOk()).toBe(true);
        expect(jwtClient.createCredentialsFromURL).not.toHaveBeenCalled();
        expect(res.unwrap().access_token).toBe('ghs_old');
        expect(typeof res.unwrap().jwtToken).toBe('string');
    });
});
