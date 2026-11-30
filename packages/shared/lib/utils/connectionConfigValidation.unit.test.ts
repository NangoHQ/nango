import { afterEach, describe, expect, it } from 'vitest';

import { getProvider } from '@nangohq/providers';

import { getSimpleOAuth2ClientConfig } from '../clients/oauth2.client.js';
import { envs } from '../env.js';
import {
    assertOAuthUrlAllowed,
    findDisallowedProviderMetadata,
    getOAuthHostCheckMode,
    getOAuthUrlHostKeys,
    isProviderUrlAllowed,
    makeOAuthUrl,
    usesNangoManagedCredentials,
    validateCallerConnectionConfig,
    validateConnectionConfigValue
} from './connectionConfigValidation.js';

import type { Config as ProviderConfig } from '../models/index.js';
import type { Provider, SimplifiedJSONSchema } from '@nangohq/types';

// A Nango-managed integration: the checks always enforce, whatever NANGO_OAUTH_HOST_CHECK says.
const providerConfig = { oauth_client_id: 'client-id', oauth_client_secret: 'client-secret', shared_credentials_id: 1 } as ProviderConfig;
const customerProviderConfig = { oauth_client_id: 'client-id', oauth_client_secret: 'client-secret', shared_credentials_id: null } as ProviderConfig;

function field(overrides: Partial<SimplifiedJSONSchema>): SimplifiedJSONSchema {
    return { type: 'string', title: '', description: '', order: 0, automated: false, ...overrides };
}

function mustGetProvider(name: string): Provider {
    const provider = getProvider(name);
    if (!provider) {
        throw new Error(`missing provider ${name}`);
    }
    return provider;
}

/**
 * Mirrors the OAuth2 flow: caller params are validated, then the authorization and token URLs are built
 * (oauth2Request / the token exchange both go through getSimpleOAuth2ClientConfig).
 */
function startOAuth(
    providerName: string,
    params: Record<string, string>,
    providerMetadata: Record<string, string> = {}
): { status: 'rejected' } | { status: 'built'; authorize: string; token: string } {
    const provider = mustGetProvider(providerName);
    const { connectionConfig, errors } = validateCallerConnectionConfig(provider, providerConfig, params);
    if (errors.length > 0 || findDisallowedProviderMetadata(provider, providerConfig, providerMetadata).length > 0) {
        return { status: 'rejected' };
    }

    try {
        const config = getSimpleOAuth2ClientConfig(providerConfig, provider, { ...providerMetadata, ...connectionConfig });
        const auth = config.auth as { authorizeHost: string; authorizePath: string; tokenHost: string; tokenPath: string };
        return { status: 'built', authorize: `${auth.authorizeHost}${auth.authorizePath}`, token: `${auth.tokenHost}${auth.tokenPath}` };
    } catch {
        return { status: 'rejected' };
    }
}

const attackerValues = [
    'evil.example',
    'evil.example/',
    'evil.example?',
    'evil.example#',
    'evil.example:443',
    'evil.example%2F',
    'evil.example\\',
    'user@evil.example',
    'https://evil.example'
];

const affectedFields: [provider: string, field: string][] = [
    ['salesforce', 'hostname'],
    ['salesforce-sandbox', 'hostname'],
    ['typeform', 'authHost'],
    ['smartsheet', 'domain'],
    ['smartsheet', 'app_host'],
    ['intercom', 'region'],
    ['zendesk', 'subdomain'],
    ['zoho', 'extension'],
    ['zoho-crm', 'extension'],
    ['zoho-crm', 'accounts-server']
];

describe('NAN-8558: connection params cannot redirect OAuth URLs', () => {
    describe.each(affectedFields)('%s %s', (providerName, field) => {
        it.each(attackerValues)('never builds a URL outside the provider hosts for %s', (value) => {
            const result = startOAuth(providerName, { [field]: value });
            if (result.status === 'rejected') {
                return;
            }

            const provider = mustGetProvider(providerName);
            expect(new URL(result.authorize).hostname).not.toContain('evil.example');
            expect(new URL(result.token).hostname).not.toContain('evil.example');
            expect(isProviderUrlAllowed(provider, result.authorize)).toBe(true);
            // Before the callback, a token URL that needs callback metadata is a placeholder that is never called.
            if (result.token !== 'https://placeholder.invalid/') {
                expect(isProviderUrlAllowed(provider, result.token)).toBe(true);
            }
        });
    });

    it('rejects a Typeform authHost outside its enum', () => {
        expect(startOAuth('typeform', { authHost: 'evil.example' })).toEqual({ status: 'rejected' });
    });

    it('rejects a Salesforce hostname outside the Salesforce domains', () => {
        expect(startOAuth('salesforce-sandbox', { hostname: 'evil.example' })).toEqual({ status: 'rejected' });
    });

    it('rejects a Zoho accounts-server from the callback that is not a Zoho host', () => {
        expect(startOAuth('zoho-crm', {}, { 'accounts-server': 'https://evil.example' })).toEqual({ status: 'rejected' });
    });

    it('drops a Zoho accounts-server preset by the caller', () => {
        const { connectionConfig, errors } = validateCallerConnectionConfig(mustGetProvider('zoho-crm'), providerConfig, {
            'accounts-server': 'https://evil.example'
        });
        expect(errors).toEqual([]);
        expect(connectionConfig).toEqual({});
    });

    it('drops a Salesforce instance_url preset by the caller', () => {
        const { connectionConfig } = validateCallerConnectionConfig(mustGetProvider('salesforce'), providerConfig, {
            instance_url: 'https://evil.example',
            hostname: 'acme.my.salesforce.com'
        });
        expect(connectionConfig).toEqual({ hostname: 'acme.my.salesforce.com' });
    });

    it('keeps undeclared caller params', () => {
        const { connectionConfig, errors } = validateCallerConnectionConfig(mustGetProvider('salesforce'), providerConfig, { oauth_scopes_override: 'api' });
        expect(errors).toEqual([]);
        expect(connectionConfig).toEqual({ oauth_scopes_override: 'api' });
    });
});

describe('NAN-8558: legitimate values still work', () => {
    it.each([
        ['salesforce', {}, 'https://login.salesforce.com/services/oauth2/token'],
        ['salesforce', { hostname: 'acme.my.salesforce.com' }, 'https://acme.my.salesforce.com/services/oauth2/token'],
        ['salesforce-sandbox', {}, 'https://test.salesforce.com/services/oauth2/token'],
        ['salesforce-sandbox', { hostname: 'acme--dev.sandbox.my.salesforce.com' }, 'https://acme--dev.sandbox.my.salesforce.com/services/oauth2/token'],
        ['typeform', { authHost: 'api.typeform.eu' }, 'https://api.typeform.eu/oauth/token'],
        ['typeform', {}, 'https://api.typeform.com/oauth/token'],
        ['smartsheet', { domain: 'smartsheet.eu' }, 'https://api.smartsheet.eu/2.0/token'],
        ['intercom', { region: 'eu' }, 'https://api.eu.intercom.io/auth/eagle/token'],
        ['intercom', { region: 'au' }, 'https://api.au.intercom.io/auth/eagle/token'],
        ['intercom', {}, 'https://api.intercom.io/auth/eagle/token'],
        ['zendesk', { subdomain: 'acme' }, 'https://acme.zendesk.com/oauth/tokens'],
        ['zoho-crm', { extension: 'eu' }, 'https://accounts.zoho.eu/oauth/v2/token'],
        ['zoho-crm', { extension: 'com.au' }, 'https://accounts.zoho.com.au/oauth/v2/token'],
        // Hosts and data centres seen on prod connections
        ['salesforce', { hostname: 'acme.develop.my.salesforce-setup.com' }, 'https://acme.develop.my.salesforce-setup.com/services/oauth2/token'],
        ['salesforce', { hostname: 'acme.my.salesforce-setup.com' }, 'https://acme.my.salesforce-setup.com/services/oauth2/token'],
        ['salesforce', { hostname: 'acme.scratch.my.salesforce.com' }, 'https://acme.scratch.my.salesforce.com/services/oauth2/token'],
        ['salesforce-sandbox', { hostname: 'acme.sandbox.my.salesforce-sites.com' }, 'https://acme.sandbox.my.salesforce-sites.com/services/oauth2/token'],
        ['zoho-crm', { extension: 'ca' }, 'https://accounts.zohocloud.ca/oauth/v2/token'],
        ['zoho-crm', { extension: 'sa' }, 'https://accounts.zoho.sa/oauth/v2/token'],
        ['zoho-crm', { extension: 'ae' }, 'https://accounts.zoho.ae/oauth/v2/token']
    ] as [string, Record<string, string>, string][])('%s %j', (providerName, params, expectedTokenUrl) => {
        const result = startOAuth(providerName, params);
        expect(result.status).toBe('built');
        expect(result.status === 'built' && result.token).toBe(expectedTokenUrl);
    });

    it.each(['https://accounts.zoho.eu', 'https://accounts.zoho.com', 'https://accounts.zohocloud.ca', 'https://accounts.zoho.ae', 'https://accounts.zoho.sa'])(
        'accepts the Zoho accounts-server %s from the callback',
        (server) => {
            const result = startOAuth('zoho-crm', {}, { 'accounts-server': server });
            expect(result.status).toBe('built');
            expect(result.status === 'built' && result.token).toBe(`${server}/oauth/v2/token`);
        }
    );
});

describe('customer-managed integrations', () => {
    it('restricts providers with allowed_hosts too', () => {
        expect(() => getSimpleOAuth2ClientConfig(customerProviderConfig, mustGetProvider('salesforce'), { hostname: 'login.acme.example' })).toThrow();
    });

    it('keeps the host of a self-hosted provider without allowed_hosts', () => {
        const config = getSimpleOAuth2ClientConfig(customerProviderConfig, mustGetProvider('canvas-lms'), { hostname: 'canvas.acme.example' });
        const auth = config.auth as { authorizeHost: string; tokenHost: string };
        expect(auth.authorizeHost).toBe('https://canvas.acme.example');
        expect(auth.tokenHost).toBe('https://canvas.acme.example');
    });

    it('still cannot break out of a subdomain template', () => {
        expect(() => getSimpleOAuth2ClientConfig(customerProviderConfig, mustGetProvider('zendesk'), { subdomain: 'evil.example/' })).toThrow();
    });

    it('is not treated as Nango-managed', () => {
        expect(usesNangoManagedCredentials(customerProviderConfig)).toBe(false);
        expect(usesNangoManagedCredentials(providerConfig)).toBe(true);
    });
});

describe('NANGO_OAUTH_HOST_CHECK', () => {
    afterEach(() => {
        envs.NANGO_OAUTH_HOST_CHECK = 'enforce';
    });

    it('enforces by default', () => {
        expect(getOAuthHostCheckMode(customerProviderConfig)).toBe('enforce');
    });

    it.each(['log', 'off'] as const)('%s: lets a customer-managed integration through', (mode) => {
        envs.NANGO_OAUTH_HOST_CHECK = mode;
        const salesforce = mustGetProvider('salesforce');

        expect(getOAuthHostCheckMode(customerProviderConfig)).toBe(mode);
        const config = getSimpleOAuth2ClientConfig(customerProviderConfig, salesforce, { hostname: 'login.acme.example' });
        expect((config.auth as { tokenHost: string }).tokenHost).toBe('https://login.acme.example');
        expect(validateCallerConnectionConfig(salesforce, customerProviderConfig, { hostname: 'evil.example/', instance_url: 'https://x.example' })).toEqual({
            connectionConfig: { hostname: 'evil.example/', instance_url: 'https://x.example' },
            errors: []
        });
        expect(findDisallowedProviderMetadata(salesforce, customerProviderConfig, { instance_url: 'https://evil.example' })).toEqual([]);
    });

    it.each(['log', 'off'] as const)('%s: still enforces on Nango-managed credentials', (mode) => {
        envs.NANGO_OAUTH_HOST_CHECK = mode;
        const salesforce = mustGetProvider('salesforce');

        expect(getOAuthHostCheckMode(providerConfig)).toBe('enforce');
        expect(() => assertOAuthUrlAllowed(salesforce, providerConfig, 'https://evil.example/services/oauth2/token')).toThrow();
        expect(validateCallerConnectionConfig(salesforce, providerConfig, { hostname: 'evil.example/' }).errors).toHaveLength(1);
        expect(findDisallowedProviderMetadata(salesforce, providerConfig, { instance_url: 'https://evil.example' })).toEqual(['instance_url']);
        expect(() => getSimpleOAuth2ClientConfig(providerConfig, mustGetProvider('canvas-lms'), { hostname: 'canvas.instructure.com' })).toThrow();
    });

    it('off: still cannot break out of a subdomain template on Nango-managed credentials', () => {
        envs.NANGO_OAUTH_HOST_CHECK = 'off';
        expect(() => getSimpleOAuth2ClientConfig(providerConfig, mustGetProvider('zendesk'), { subdomain: 'evil.example/' })).toThrow();
    });
});

describe('makeOAuthUrl', () => {
    const template = 'https://${connectionConfig.subdomain}.zendesk.com/oauth/tokens';

    afterEach(() => {
        envs.NANGO_OAUTH_HOST_CHECK = 'enforce';
    });

    it('enforce: builds the URL with makeUrl', () => {
        expect(makeOAuthUrl(template, { subdomain: 'acme' }, { integration: customerProviderConfig }).href).toBe('https://acme.zendesk.com/oauth/tokens');
        expect(() => makeOAuthUrl(template, { subdomain: 'acme/' }, { integration: customerProviderConfig })).toThrow('Invalid URL after interpolation');
    });

    it.each(['log', 'off'] as const)('%s: builds the URL the pre-hardening way for a customer-managed integration', (mode) => {
        envs.NANGO_OAUTH_HOST_CHECK = mode;
        expect(makeOAuthUrl(template, { subdomain: 'acme/' }, { integration: customerProviderConfig }).href).toBe('https://acme/.zendesk.com/oauth/tokens');
    });

    it.each(['log', 'off'] as const)('%s: still uses makeUrl on Nango-managed credentials', (mode) => {
        envs.NANGO_OAUTH_HOST_CHECK = mode;
        expect(() => makeOAuthUrl(template, { subdomain: 'acme/' }, { integration: providerConfig })).toThrow('Invalid URL after interpolation');
    });
});

describe('token refresh', () => {
    it('does not build the authorization URL', () => {
        const config = getSimpleOAuth2ClientConfig(
            customerProviderConfig,
            mustGetProvider('amazon-selling-partner'),
            { domain: 'sellercentral.amazon.com?' },
            {
                withAuthorizeUrl: false
            }
        );
        const auth = config.auth as { authorizeHost?: string; tokenHost: string };
        expect(auth.authorizeHost).toBeUndefined();
        expect(auth.tokenHost).toBe('https://api.amazon.com');
    });
});

describe('Nango-managed integrations fail closed', () => {
    it('rejects a provider that builds an OAuth host from config without allowed_hosts', () => {
        expect(() => getSimpleOAuth2ClientConfig(providerConfig, mustGetProvider('canvas-lms'), { hostname: 'canvas.instructure.com' })).toThrow();
    });

    it('allows a provider with fixed OAuth hosts', () => {
        const config = getSimpleOAuth2ClientConfig(providerConfig, mustGetProvider('github'), {});
        expect((config.auth as { tokenHost: string }).tokenHost).toBe('https://github.com');
    });
});

describe('getOAuthUrlHostKeys', () => {
    it.each([
        ['salesforce', ['hostname']],
        ['intercom', ['region']],
        ['zendesk', ['subdomain']],
        ['zoho-crm', ['extension', 'accounts-server']],
        ['canvas-lms', ['hostname']],
        ['github', []],
        ['hubspot', []]
    ] as [string, string[]][])('%s', (providerName, expected) => {
        expect([...getOAuthUrlHostKeys(mustGetProvider(providerName))].sort()).toEqual([...expected].sort());
    });
});

describe('validateCallerConnectionConfig only checks URL host fields', () => {
    const provider = {
        auth_mode: 'OAUTH2',
        token_url: 'https://${connectionConfig.region}.example.com/oauth/token',
        connection_config: {
            region: field({ title: 'Region', enum: ['eu', 'us'] }),
            plan: field({ title: 'Plan', enum: ['free', 'pro'] })
        }
    } as unknown as Provider;

    it('rejects an invalid host field', () => {
        expect(validateCallerConnectionConfig(provider, providerConfig, { region: 'evil.example/' }).errors).toEqual([
            { field: 'region', message: 'Region must be one of: eu, us' }
        ]);
    });

    it('leaves other fields alone', () => {
        expect(validateCallerConnectionConfig(provider, providerConfig, { region: 'eu', plan: 'enterprise' })).toEqual({
            connectionConfig: { region: 'eu', plan: 'enterprise' },
            errors: []
        });
    });
});

describe('isProviderUrlAllowed', () => {
    it('accepts a stored hostname with a trailing dot on refresh', () => {
        expect(isProviderUrlAllowed(mustGetProvider('salesforce'), 'https://acme.my.salesforce.com./services/oauth2/token')).toBe(true);
    });

    it('rejects a lookalike host', () => {
        expect(isProviderUrlAllowed(mustGetProvider('salesforce'), 'https://acme.my.salesforce.com.evil.example/services/oauth2/token')).toBe(false);
        expect(isProviderUrlAllowed(mustGetProvider('salesforce'), 'https://evilsalesforce.com/services/oauth2/token')).toBe(false);
    });
});

describe('findDisallowedProviderMetadata', () => {
    it.each([
        ['salesforce', { instance_url: 'https://acme.my.salesforce.com' }, []],
        ['salesforce', { instance_url: 'https://acme--dev.sandbox.my.salesforce.com' }, []],
        ['salesforce', { instance_url: 'https://acme.develop.lightning.force.com' }, []],
        ['salesforce', { instance_url: 'https://acme.trailblaze.my.salesforce.com' }, []],
        ['salesforce', { instance_url: 'https://acme.sfcrmapps.cn' }, ['instance_url']],
        ['salesforce', { instance_url: 'https://evil.example' }, ['instance_url']],
        ['salesforce', { instance_url: 'https://acme.my.salesforce.com.evil.example' }, ['instance_url']],
        ['salesforce', { instance_url: 'https://user@evil.example' }, ['instance_url']],
        ['salesforce', { instance_url: 'http://acme.my.salesforce.com' }, ['instance_url']],
        ['pipedrive', { api_domain: 'https://acme.pipedrive.com' }, []],
        ['pipedrive', { api_domain: 'https://evil.example' }, ['api_domain']],
        ['zoho', { api_domain: 'https://www.zohoapis.eu' }, []],
        ['zoho', { api_domain: 'https://www.zohoapis.ca' }, []],
        ['zoho', { api_domain: 'https://www.zohoapis.ae' }, []],
        ['zoho', { 'accounts-server': 'https://10.0.0.10' }, ['accounts-server']],
        ['zoho', { api_domain: 'https://evilzohoapis.eu' }, ['api_domain']],
        ['zoho-crm', { api_domain: 'https://evil.example' }, ['api_domain']]
    ] as [string, Record<string, string>, string[]][])('%s %j', (providerName, metadata, expected) => {
        expect(findDisallowedProviderMetadata(mustGetProvider(providerName), providerConfig, metadata)).toEqual(expected);
    });

    it('does not restrict providers without allowed_hosts', () => {
        expect(findDisallowedProviderMetadata({}, providerConfig, { instance_url: 'https://anything.example' })).toEqual([]);
    });
});

describe('validateConnectionConfigValue', () => {
    it('enforces enums', () => {
        expect(validateConnectionConfigValue(field({ title: 'Region', enum: ['eu', 'au'] }), 'evil.example/')).toBe('Region must be one of: eu, au');
    });

    it('enforces patterns', () => {
        expect(validateConnectionConfigValue(field({ title: 'Subdomain', pattern: '^[a-z0-9_-]+$' }), 'evil.example/')).toBe('Subdomain has an invalid format');
    });

    it('accepts an empty optional value', () => {
        expect(validateConnectionConfigValue(field({ title: 'Region', enum: ['eu'], optional: true }), '')).toBeNull();
    });
});
