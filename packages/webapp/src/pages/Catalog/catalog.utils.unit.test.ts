import { describe, expect, it } from 'vitest';

import {
    countIntegrationsByProvider,
    filterProviders,
    formatFunctionCounts,
    getCalloutCustomSetupLabel,
    getCardMeta,
    getCategoryLabel,
    getCustomSetupDescription,
    getCustomSetupLabel,
    getInitials,
    getOneClickSetupBody,
    listCategories,
    sortProviders
} from './catalog.utils';

import type { ApiProviderListItem } from '@nangohq/types';

function provider(overrides: Partial<ApiProviderListItem> & Pick<ApiProviderListItem, 'name'>): ApiProviderListItem {
    return {
        displayName: overrides.name,
        authMode: 'OAUTH2',
        docs: '',
        preConfigured: false,
        preConfiguredScopes: [],
        instantSetup: null,
        functionCounts: { tools: 0, syncs: 0 },
        ...overrides
    };
}

describe('getOneClickSetupBody', () => {
    it('uses Nango’s credentials when Nango manages the app', () => {
        expect(getOneClickSetupBody(provider({ name: 'hubspot', instantSetup: 'nango-managed-app' }))).toEqual({
            provider: 'hubspot',
            useSharedCredentials: true
        });
    });

    it.each(['API_KEY', 'BASIC', 'OAUTH2_CC', 'JWT', 'NONE'] as const)('creates a %s integration without credentials', (authMode) => {
        expect(getOneClickSetupBody(provider({ name: 'x', authMode, instantSetup: 'no-dev-app' }))).toEqual({ provider: 'x', useSharedCredentials: false });
    });

    it.each(['MCP_OAUTH2', 'MCP_OAUTH2_GENERIC'] as const)('creates a %s integration with default auth settings', (authMode) => {
        expect(getOneClickSetupBody(provider({ name: 'x', authMode, instantSetup: 'no-dev-app' }))).toEqual({
            provider: 'x',
            useSharedCredentials: false,
            auth: { authType: authMode }
        });
    });

    it('needs the setup form when the provider has no instant setup, such as one with required setup fields', () => {
        expect(getOneClickSetupBody(provider({ name: 'x', authMode: 'TBA', instantSetup: null }))).toBeNull();
    });
});

describe('countIntegrationsByProvider', () => {
    it('counts every integration of the same provider', () => {
        const counts = countIntegrationsByProvider([{ provider: 'github' }, { provider: 'github' }, { provider: 'slack' }]);
        expect(counts.get('github')).toBe(2);
        expect(counts.get('slack')).toBe(1);
        expect(counts.get('linear')).toBeUndefined();
    });
});

describe('sortProviders', () => {
    const providers = [
        provider({ name: 'zendesk', displayName: 'Zendesk', categories: ['support', 'popular'] }),
        provider({ name: '3cx', displayName: '3CX' }),
        provider({ name: 'airtable', displayName: 'Airtable', categories: ['popular'] }),
        provider({ name: 'acuity', displayName: 'acuity Scheduling' })
    ];

    it('puts popular providers first, each group A–Z', () => {
        expect(sortProviders(providers, 'popular').map((p) => p.name)).toEqual(['airtable', 'zendesk', '3cx', 'acuity']);
    });

    it('sorts everything A–Z, ignoring case', () => {
        expect(sortProviders(providers, 'alphabetical').map((p) => p.name)).toEqual(['3cx', 'acuity', 'airtable', 'zendesk']);
    });
});

describe('filterProviders', () => {
    const providers = [
        provider({ name: 'github', authMode: 'OAUTH2', categories: ['dev-tools'] }),
        provider({ name: 'gitlab', authMode: 'API_KEY', categories: ['dev-tools'], instantSetup: 'no-dev-app' }),
        provider({ name: 'stripe', authMode: 'API_KEY', categories: ['payment'], instantSetup: 'no-dev-app' })
    ];

    it('combines category and instant filters', () => {
        expect(filterProviders(providers, { category: 'dev-tools', instantOnly: true }).map((p) => p.name)).toEqual(['gitlab']);
    });

    it('keeps everything without filters', () => {
        expect(filterProviders(providers, { category: null, instantOnly: false })).toHaveLength(3);
    });
});

describe('listCategories', () => {
    it('counts categories, hides popular, and sorts by label', () => {
        const categories = listCategories([{ categories: ['popular', 'crm', 'accounting'] }, { categories: ['crm'] }, {}]);
        expect(categories).toEqual([
            { slug: 'accounting', label: 'Accounting', count: 1 },
            { slug: 'crm', label: 'CRM', count: 2 }
        ]);
    });
});

describe('getCategoryLabel', () => {
    it('uses the known label, or capitalizes each word', () => {
        expect(getCategoryLabel('dev-tools')).toBe('Dev Tools');
        expect(getCategoryLabel('ats')).toBe('ATS');
        expect(getCategoryLabel('new-thing')).toBe('New Thing');
    });
});

describe('formatFunctionCounts', () => {
    it('leaves out zero parts and pluralizes', () => {
        expect(formatFunctionCounts({ tools: 32, syncs: 5 })).toBe('32 tools · 5 syncs');
        expect(formatFunctionCounts({ tools: 1, syncs: 0 })).toBe('1 tool');
        expect(formatFunctionCounts({ tools: 0, syncs: 2 })).toBe('2 syncs');
        expect(formatFunctionCounts({ tools: 0, syncs: 0 })).toBeNull();
    });
});

describe('getCustomSetupLabel', () => {
    it('names what the add form offers for each auth mode', () => {
        expect(getCustomSetupLabel({ authMode: 'OAUTH2' })).toBe('Add with custom OAuth app');
        expect(getCustomSetupLabel({ authMode: 'OAUTH1' })).toBe('Add with custom OAuth app');
        expect(getCustomSetupLabel({ authMode: 'APP' })).toBe('Add with custom app');
        expect(getCustomSetupLabel({ authMode: 'MCP_OAUTH2' })).toBe('Add with custom scopes');
        expect(getCustomSetupLabel({ authMode: 'MCP_OAUTH2_GENERIC' })).toBe('Add with custom client');
        expect(getCustomSetupLabel({ authMode: 'API_KEY' })).toBe('Add with custom settings');
    });
});

describe('getCalloutCustomSetupLabel', () => {
    it('says custom app for Nango-managed app providers and keeps MCP labels specific', () => {
        expect(getCalloutCustomSetupLabel({ authMode: 'OAUTH2' })).toBe('Add with custom app');
        expect(getCalloutCustomSetupLabel({ authMode: 'APP' })).toBe('Add with custom app');
        expect(getCalloutCustomSetupLabel({ authMode: 'MCP_OAUTH2' })).toBe('Add with custom scopes');
    });
});

describe('getCustomSetupDescription', () => {
    it('names what the custom form asks for', () => {
        expect(getCustomSetupDescription({ authMode: 'OAUTH2', displayName: 'Confluence' })).toBe('Enter the client ID and secret from your Confluence app.');
        expect(getCustomSetupDescription({ authMode: 'MCP_OAUTH2', displayName: 'Notion (MCP)' })).toBe(
            'Choose the scopes your users grant when they connect.'
        );
    });
});

describe('getCardMeta', () => {
    it('shows function counts, never categories', () => {
        expect(getCardMeta({ functionCounts: { tools: 3, syncs: 1 }, categories: ['crm'] })).toBe('3 tools · 1 sync');
        expect(getCardMeta({ functionCounts: { tools: 0, syncs: 0 }, categories: ['popular', 'crm', 'dev-tools'] })).toBe('No pre-built tools yet');
        expect(getCardMeta({ functionCounts: { tools: 0, syncs: 0 }, categories: ['productivity', 'mcp'] })).toBe('All MCP tools');
    });
});

describe('getInitials', () => {
    it('uses the first letters of the first two words, ignoring qualifiers in parentheses', () => {
        expect(getInitials('Acuity Scheduling')).toBe('AS');
        expect(getInitials('ActiveCampaign')).toBe('AC');
        expect(getInitials('Addepar (Basic Auth)')).toBe('AD');
    });
});
