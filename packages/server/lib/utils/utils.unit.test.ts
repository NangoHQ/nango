import { describe, expect, it } from 'vitest';

import {
    getAdditionalAuthorizationParams,
    isBinaryContentType,
    mergeIntegrationConfigIntoConnectionConfig,
    missesInterpolationParam,
    parseConnectionConfigParamsFromTemplate,
    withMcpAuthorizationParams
} from './utils.js';

import type { Provider } from '@nangohq/types';

describe('Utils unit tests', () => {
    it('Should parse config params in authorization_url', () => {
        const params = parseConnectionConfigParamsFromTemplate({
            display_name: 'test',
            docs: '',
            auth_mode: 'OAUTH2',
            authorization_url: 'https://api.${connectionConfig.auth}.com/oauth/authorize',
            token_url: 'n/a',
            proxy: {
                base_url: 'https://api.domain.com'
            }
        });
        expect(params).toEqual(['auth']);
    });
    it('Should parse config params in token_url', () => {
        const params = parseConnectionConfigParamsFromTemplate({
            display_name: 'test',
            docs: '',
            auth_mode: 'OAUTH2',
            authorization_url: 'n/a',
            token_url: 'https://api.${connectionConfig.token}.com/oauth/access_token',
            proxy: {
                base_url: 'https://api.domain.com'
            }
        });
        expect(params).toEqual(['token']);
    });

    it('Should parse config params in proxy_url', () => {
        const params = parseConnectionConfigParamsFromTemplate({
            display_name: 'test',
            docs: '',
            auth_mode: 'OAUTH2',
            authorization_url: 'n/a',
            token_url: 'n/a',
            proxy: {
                base_url: 'https://${connectionConfig.subdomain}.freshdesk.com'
            }
        });
        expect(params).toEqual(['subdomain']);
    });
    it('Should ignore config param in proxy.base_url if in redirect_uri_metadata', () => {
        const params = parseConnectionConfigParamsFromTemplate({
            display_name: 'test',
            docs: '',
            auth_mode: 'OAUTH2',
            authorization_url: 'n/a',
            token_url: 'n/a',
            redirect_uri_metadata: ['instance_url'],
            proxy: {
                base_url: '${connectionConfig.instance_url}'
            }
        });
        expect(params).toEqual([]);
    });
    it('Should ignore config param in proxy.base_url if in token_response_metadata', () => {
        const params = parseConnectionConfigParamsFromTemplate({
            display_name: 'test',
            docs: '',
            auth_mode: 'OAUTH2',
            authorization_url: 'n/a',
            token_url: 'n/a',
            token_response_metadata: ['api_domain'],
            proxy: {
                base_url: 'https://${connectionConfig.api_domain}'
            }
        });
        expect(params).toEqual([]);
    });
    it('Should ignore config param in proxy.headers if in redirect_uri_metadata', () => {
        const params = parseConnectionConfigParamsFromTemplate({
            display_name: 'test',
            docs: '',
            auth_mode: 'OAUTH2',
            authorization_url: 'n/a',
            token_url: 'n/a',
            redirect_uri_metadata: ['some_header'],
            proxy: {
                headers: {
                    'X-Some-Header': '${connectionConfig.some_header}'
                },
                base_url: 'n/a'
            }
        });
        expect(params).toEqual([]);
    });
    it('Should ignore config param in proxy.headers if in token_response_metadata', () => {
        const params = parseConnectionConfigParamsFromTemplate({
            display_name: 'test',
            docs: '',
            auth_mode: 'OAUTH2',
            authorization_url: 'n/a',
            token_url: 'n/a',
            token_response_metadata: ['another_header'],
            proxy: {
                headers: {
                    'X-Another-Header': '${connectionConfig.another_header}'
                },
                base_url: 'n/a'
            }
        });
        expect(params).toEqual([]);
    });
    it('Should not ignore param in token_response_metadata if also in authorization_url', () => {
        const params = parseConnectionConfigParamsFromTemplate({
            display_name: 'test',
            docs: '',
            auth_mode: 'OAUTH2',
            authorization_url: 'https://${connectionConfig.provider_domain}.com/oauth/authorize',
            token_url: 'n/a',
            token_response_metadata: ['provider_domain'],
            proxy: {
                base_url: 'https://${connectionConfig.provider_domain}'
            }
        });
        expect(params).toEqual(['provider_domain']);
    });
    it('Should not ignore param in token_response_metadata if also in token_url', () => {
        const params = parseConnectionConfigParamsFromTemplate({
            display_name: 'test',
            docs: '',
            auth_mode: 'OAUTH2',
            authorization_url: 'https://provider.com/oauth/authorize',
            token_url: 'https://${connectionConfig.some_domain}.com/oauth/access_token',
            token_response_metadata: ['some_domain'],
            proxy: {
                base_url: 'https://${connectionConfig.some_domain}'
            }
        });
        expect(params).toEqual(['some_domain']);
    });

    it('Should return additional authorization params with string values only and preserve undefined values', () => {
        const params = {
            key1: 'value1',
            key2: 123,
            key3: true,
            key4: 'undefined',
            key5: 'value5'
        };

        const result = getAdditionalAuthorizationParams(params);
        expect(result).toEqual({
            key1: 'value1',
            key4: undefined,
            key5: 'value5'
        });
    });

    it('Should return an empty object when no string values are present', () => {
        const params = {
            key1: 123,
            key2: true
        };

        const result = getAdditionalAuthorizationParams(params);
        expect(result).toEqual({});
    });

    it('Should handle an empty params object', () => {
        const params = {};

        const result = getAdditionalAuthorizationParams(params);
        expect(result).toEqual({});
    });

    it('Should handle an non-object param', () => {
        const params = "I'm not an object";

        const result = getAdditionalAuthorizationParams(params);
        expect(result).toEqual({});
    });

    it('Should handle a null & undefined param', () => {
        let result = getAdditionalAuthorizationParams(null);
        expect(result).toEqual({});
        result = getAdditionalAuthorizationParams(undefined);
        expect(result).toEqual({});
    });
});

describe('missesInterpolationParam', () => {
    it('Should return false when single string is fully interpolated', () => {
        const template = 'https://api.${region}.example.com';
        const replacers = { region: 'us-east-1' };
        expect(missesInterpolationParam(template, replacers)).toBe(false);
    });

    it('Should return true when single string has missing param', () => {
        const template = 'https://api.${region}.example.com';
        const replacers = {};
        expect(missesInterpolationParam(template, replacers)).toBe(true);
    });

    it('Should return false when fallback is used (first part missing, fallback complete)', () => {
        const template = 'https://api.${region}.example.com || https://api.example.com';
        const replacers = {};
        expect(missesInterpolationParam(template, replacers)).toBe(false);
    });

    it('Should return false when first part is interpolated (fallback ignored)', () => {
        const template = 'https://api.${region}.example.com || https://api.fallback.com';
        const replacers = { region: 'eu' };
        expect(missesInterpolationParam(template, replacers)).toBe(false);
    });

    it('Should return false when no interpolation needed', () => {
        const template = 'https://api.example.com';
        const replacers = {};
        expect(missesInterpolationParam(template, replacers)).toBe(false);
    });

    it('Should return false when primary connectionConfig param is provided and fallback is missing', () => {
        const template = 'https://${connectionConfig.hostname}/oauth2/v1/token || https://${connectionConfig.subdomain}.okta.com/oauth2/v1/token';
        const replacers = { hostname: 'trial-123.okta.com' };
        expect(missesInterpolationParam(template, replacers)).toBe(false);
    });

    it('Should return false when primary connectionConfig param is missing but fallback is provided', () => {
        const template = 'https://${connectionConfig.hostname}/oauth2/v1/token || https://${connectionConfig.subdomain}.okta.com/oauth2/v1/token';
        const replacers = { subdomain: 'trial-123' };
        expect(missesInterpolationParam(template, replacers)).toBe(false);
    });

    it('Should return true when both primary and fallback connectionConfig params are missing', () => {
        const template = 'https://${connectionConfig.hostname}/oauth2/v1/token || https://${connectionConfig.subdomain}.okta.com/oauth2/v1/token';
        const replacers = {};
        expect(missesInterpolationParam(template, replacers)).toBe(true);
    });
});

describe('isBinaryContentType', () => {
    it.each(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/heic', 'image/jpeg; charset=binary'])('Should treat %s as binary', (contentType) => {
        expect(isBinaryContentType(contentType)).toBe(true);
    });

    it.each(['application/pdf', 'application/octet-stream', 'video/mp4', 'audio/mpeg'])(
        'Should keep existing binary content-type support for %s',
        (contentType) => {
            expect(isBinaryContentType(contentType)).toBe(true);
        }
    );

    it.each(['application/json', 'application/x-www-form-urlencoded', undefined])('Should not treat %s as binary', (contentType) => {
        expect(isBinaryContentType(contentType)).toBe(false);
    });
});

describe('mergeIntegrationConfigIntoConnectionConfig', () => {
    const providerWithIntegrationConfig: Provider = {
        display_name: 'test',
        docs: '',
        auth_mode: 'OAUTH2',
        authorization_url: 'https://marketplace.example.com/oauth/v2/${connectionConfig.appDomain}/authorize',
        token_url: 'n/a',
        proxy: { base_url: 'https://api.example.com' },
        integration_config: {
            appDomain: { type: 'string', title: 'App Domain', description: 'The app domain', order: 1, automated: false },
            apiSecret: { type: 'string', title: 'API Secret', description: 'Not part of the dual-declaration fallback', order: 2, automated: false }
        },
        connection_config: {
            appDomain: { type: 'string', title: 'App Domain', description: 'The app domain', order: 1, automated: false }
        }
    };

    const providerWithoutIntegrationConfig: Provider = {
        display_name: 'test',
        docs: '',
        auth_mode: 'OAUTH2',
        authorization_url: 'https://marketplace.example.com/oauth/v2/authorize',
        token_url: 'n/a',
        proxy: { base_url: 'https://api.example.com' }
    };

    it('fills a connectionConfig placeholder from the integration custom field', () => {
        const connectionConfig: Record<string, string> = {};
        mergeIntegrationConfigIntoConnectionConfig(providerWithIntegrationConfig, { appDomain: 'acct_123' }, connectionConfig);
        expect(connectionConfig).toStrictEqual({ appDomain: 'acct_123' });
    });

    it('does not override a value the end user (or a connect-session default) already supplied', () => {
        const connectionConfig: Record<string, string> = { appDomain: 'from-end-user' };
        mergeIntegrationConfigIntoConnectionConfig(providerWithIntegrationConfig, { appDomain: 'acct_123' }, connectionConfig);
        expect(connectionConfig).toStrictEqual({ appDomain: 'from-end-user' });
    });

    it('falls back to the integration default when the end user left the field blank', () => {
        const connectionConfig: Record<string, string> = { appDomain: '' };
        mergeIntegrationConfigIntoConnectionConfig(providerWithIntegrationConfig, { appDomain: 'acct_123' }, connectionConfig);
        expect(connectionConfig).toStrictEqual({ appDomain: 'acct_123' });
    });

    it('ignores custom fields the provider does not declare in integration_config', () => {
        const connectionConfig: Record<string, string> = {};
        mergeIntegrationConfigIntoConnectionConfig(providerWithIntegrationConfig, { appDomain: 'acct_123', unrelatedField: 'x' }, connectionConfig);
        expect(connectionConfig).toStrictEqual({ appDomain: 'acct_123' });
    });

    it('never merges a field declared only in integration_config, even if the integration has a value for it', () => {
        const connectionConfig: Record<string, string> = {};
        mergeIntegrationConfigIntoConnectionConfig(providerWithIntegrationConfig, { appDomain: 'acct_123', apiSecret: 'super-secret' }, connectionConfig);
        expect(connectionConfig).toStrictEqual({ appDomain: 'acct_123' });
    });

    it('does nothing when the provider has an integration_config but no connection_config at all', () => {
        const { connection_config: _connectionConfig, ...providerWithoutConnectionConfig } = providerWithIntegrationConfig;
        const connectionConfig: Record<string, string> = {};
        mergeIntegrationConfigIntoConnectionConfig(providerWithoutConnectionConfig as Provider, { appDomain: 'acct_123' }, connectionConfig);
        expect(connectionConfig).toStrictEqual({});
    });

    it('does nothing when the provider has no integration_config schema', () => {
        const connectionConfig: Record<string, string> = {};
        mergeIntegrationConfigIntoConnectionConfig(providerWithoutIntegrationConfig, { appDomain: 'acct_123' }, connectionConfig);
        expect(connectionConfig).toStrictEqual({});
    });

    it('does nothing when the integration has no custom values', () => {
        const connectionConfig: Record<string, string> = {};
        mergeIntegrationConfigIntoConnectionConfig(providerWithIntegrationConfig, null, connectionConfig);
        expect(connectionConfig).toStrictEqual({});
    });
});

describe('withMcpAuthorizationParams', () => {
    const authorizationUrl = new URL(
        'https://auth.example.com/oauth2/authorize?response_type=code&client_id=nango&code_challenge=abc&code_challenge_method=S256&redirect_uri=https%3A%2F%2Fapi.nango.dev%2Foauth%2Fcallback&state=s1&scope=openid&resource=https%3A%2F%2Fmcp.example.com%2Fmcp&prompt=consent'
    );

    it('adds extra authorization params to the URL', () => {
        const url = withMcpAuthorizationParams(authorizationUrl, { organization_id: 'org_123' });
        expect(url.searchParams.get('organization_id')).toBe('org_123');
        expect(url.searchParams.get('resource')).toBe('https://mcp.example.com/mcp');
        expect(url.searchParams.get('code_challenge')).toBe('abc');
    });

    it('replaces a param the SDK set and removes one set to undefined', () => {
        const url = withMcpAuthorizationParams(authorizationUrl, { prompt: 'login', scope: undefined, login_hint: undefined });
        expect(url.searchParams.get('prompt')).toBe('login');
        expect(url.searchParams.get('scope')).toBe('openid');
        expect(url.searchParams.has('login_hint')).toBe(false);
    });

    it('never replaces the params that bind the code to this client, session and resource', () => {
        const url = withMcpAuthorizationParams(authorizationUrl, {
            response_type: 'token',
            client_id: 'attacker',
            redirect_uri: 'https://attacker.example.com',
            state: 'other',
            scope: 'admin',
            code_challenge: 'x',
            code_challenge_method: 'plain',
            resource: 'https://other.example.com/mcp'
        });
        expect(url.href).toBe(authorizationUrl.href);
    });

    it('leaves the original URL untouched', () => {
        withMcpAuthorizationParams(authorizationUrl, { organization_id: 'org_123' });
        expect(authorizationUrl.searchParams.has('organization_id')).toBe(false);
    });
});
