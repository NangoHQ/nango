import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import yaml from 'js-yaml';
import { describe, expect, it } from 'vitest';

import { getProvider } from '@nangohq/providers';

import { getTestConnection } from '../seeders/connection.seeder.js';
import configService from './config.service.js';
import { buildProxyHeaders } from './proxy/utils.js';
import { getDefaultProxy } from './proxy/utils.test.js';

import type { Config as ProviderConfig } from '../models/Provider.js';
import type { Provider } from '@nangohq/types';

function getIntegration(override: Partial<ProviderConfig>): ProviderConfig {
    return {
        id: 1,
        unique_key: 'test',
        provider: 'test',
        oauth_client_id: 'client-id',
        oauth_client_secret: 'client-secret',
        environment_id: 1,
        custom: { webhookSecret: 'webhook-secret' },
        missing_fields: [],
        display_name: null,
        forward_webhooks: true,
        allow_unverified_webhooks: false,
        shared_credentials_id: null,
        created_at: new Date(),
        updated_at: new Date(),
        deleted: false,
        deleted_at: null,
        ...override
    };
}

function getRealProvider(name: string): Provider {
    const provider = getProvider(name);
    if (!provider) {
        throw new Error(`${name} provider not found`);
    }
    return provider;
}

describe('toRunnerIntegrationConfig', () => {
    it('keeps the client secret of an integration on its own app', () => {
        const config = configService.toRunnerIntegrationConfig(getIntegration({}));

        expect(config).toStrictEqual({
            oauth_client_id: 'client-id',
            oauth_client_secret: 'client-secret',
            custom: { webhookSecret: 'webhook-secret' }
        });
    });

    it('passes the client id and custom, without the client secret, for a Nango-managed integration', () => {
        const config = configService.toRunnerIntegrationConfig(getIntegration({ shared_credentials_id: 736 }));

        expect(config).toStrictEqual({
            oauth_client_id: 'client-id',
            oauth_client_secret: null,
            custom: { webhookSecret: 'webhook-secret' }
        });
    });

    describe('proxy headers built in the runner from this config', () => {
        it('still signs OAuth1 requests for an integration on its own app', () => {
            const provider = getRealProvider('trello');
            const headers = buildProxyHeaders({
                config: getDefaultProxy({ provider, providerName: 'trello', providerConfigKey: 'trello' }),
                url: 'https://api.trello.com/1/members/me',
                connection: getTestConnection({
                    provider_config_key: 'trello',
                    credentials: { type: 'OAUTH1', oauth_token: 'token', oauth_token_secret: 'token-secret', raw: {} }
                }),
                integrationConfig: configService.toRunnerIntegrationConfig(getIntegration({ provider: 'trello' }))
            });

            expect(headers['authorization']).toMatch(/^OAuth /);
            expect(headers['authorization']).toContain('oauth_consumer_key="client-id"');
            expect(headers['authorization']).toContain('oauth_signature=');
        });

        it('still sends the client id and secret in the Etsy api key header for an integration on its own app', () => {
            const provider = getRealProvider('etsy');
            const headers = buildProxyHeaders({
                config: getDefaultProxy({ provider, providerName: 'etsy', providerConfigKey: 'etsy' }),
                url: 'https://api.etsy.com/v3/application/users/me',
                connection: getTestConnection({
                    provider_config_key: 'etsy',
                    credentials: { type: 'OAUTH2', access_token: 'access-token', raw: {} }
                }),
                integrationConfig: configService.toRunnerIntegrationConfig(getIntegration({ provider: 'etsy' }))
            });

            expect(headers['x-api-key']).toBe('client-id:client-secret');
            expect(headers['authorization']).toBe('Bearer access-token');
        });

        it('still sends the client id in templates that only use it, for a Nango-managed integration', () => {
            const provider = getRealProvider('adobe-analytics');
            const headers = buildProxyHeaders({
                config: getDefaultProxy({ provider, providerName: 'adobe-analytics', providerConfigKey: 'adobe-analytics' }),
                url: 'https://analytics.adobe.io/api/test',
                connection: getTestConnection({
                    provider_config_key: 'adobe-analytics',
                    credentials: { type: 'OAUTH2', access_token: 'access-token', raw: {} }
                }),
                integrationConfig: configService.toRunnerIntegrationConfig(getIntegration({ provider: 'adobe-analytics', shared_credentials_id: 736 }))
            });

            expect(headers['x-api-key']).toBe('client-id');
            expect(headers['authorization']).toBe('Bearer access-token');
        });

        it('authenticates a Nango-managed OAuth2 integration with the access token only', () => {
            const provider = getRealProvider('google-mail');
            const headers = buildProxyHeaders({
                config: getDefaultProxy({ provider, providerName: 'google-mail', providerConfigKey: 'google-mail' }),
                url: 'https://gmail.googleapis.com/gmail/v1/users/me/profile',
                connection: getTestConnection({
                    provider_config_key: 'google-mail',
                    credentials: { type: 'OAUTH2', access_token: 'access-token', raw: {} }
                }),
                integrationConfig: configService.toRunnerIntegrationConfig(getIntegration({ provider: 'google-mail', shared_credentials_id: 736 }))
            });

            expect(headers['authorization']).toBe('Bearer access-token');
            expect(Object.values(headers)).not.toContain('client-secret');
        });
    });
});

describe('providerNeedsClientSecretForProxy', () => {
    it.each([
        ['trello', true],
        ['etsy', true],
        ['google-mail', false],
        ['github-app', false],
        ['adobe-analytics', false]
    ])('returns %s -> %s', (name, expected) => {
        expect(configService.providerNeedsClientSecretForProxy(getRealProvider(name))).toBe(expected);
    });

    it('is false for every provider listed with a Nango-managed app', () => {
        const require = createRequire(import.meta.url);
        const providersYamlPath = path.join(path.dirname(require.resolve('@nangohq/providers/package.json')), 'providers.yaml');
        const entries = yaml.load(fs.readFileSync(providersYamlPath, 'utf8')) as Record<string, { nango_managed_app?: boolean }>;
        const managed = Object.entries(entries)
            .filter(([, entry]) => entry?.nango_managed_app)
            .map(([name]) => name);

        expect(managed.length).toBeGreaterThan(0);
        expect(managed.filter((name) => configService.providerNeedsClientSecretForProxy(getRealProvider(name)))).toEqual([]);
    });
});
