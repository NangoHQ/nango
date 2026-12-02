import type { ApiProviderFunctionCounts, ApiProviderListItem, PostIntegration } from '@nangohq/types';

export const POPULAR_CATEGORY = 'popular';
export const PAGE_SIZE = 48;

export type CatalogSort = 'popular' | 'alphabetical';

export function getOneClickSetupBody(provider: Pick<ApiProviderListItem, 'name' | 'instantSetup' | 'authMode'>): PostIntegration['Body'] | null {
    const { instantSetup } = provider;
    if (instantSetup === 'nango-managed-app') {
        return { provider: provider.name, useSharedCredentials: true };
    }
    if (instantSetup !== 'no-dev-app') {
        return null;
    }
    if (provider.authMode === 'MCP_OAUTH2') {
        return { provider: provider.name, useSharedCredentials: false, auth: { authType: 'MCP_OAUTH2' } };
    }
    if (provider.authMode === 'MCP_OAUTH2_GENERIC') {
        return { provider: provider.name, useSharedCredentials: false, auth: { authType: 'MCP_OAUTH2_GENERIC' } };
    }
    return { provider: provider.name, useSharedCredentials: false };
}

export function hasCustomSetup(provider: Pick<ApiProviderListItem, 'authMode' | 'preConfigured'>): boolean {
    return provider.preConfigured || provider.authMode === 'MCP_OAUTH2' || provider.authMode === 'MCP_OAUTH2_GENERIC';
}

export function getCustomSetupLabel(provider: Pick<ApiProviderListItem, 'authMode'>): string {
    switch (provider.authMode) {
        case 'OAUTH1':
        case 'OAUTH2':
            return 'Add with custom OAuth app';
        case 'APP':
            return 'Add with custom app';
        case 'MCP_OAUTH2':
            return 'Add with custom scopes';
        case 'MCP_OAUTH2_GENERIC':
            return 'Add with custom client';
        default:
            return 'Add with custom settings';
    }
}

export function getCalloutCustomSetupLabel(provider: Pick<ApiProviderListItem, 'authMode'>): string {
    if (provider.authMode === 'OAUTH1' || provider.authMode === 'OAUTH2' || provider.authMode === 'APP') {
        return 'Add with custom app';
    }
    return getCustomSetupLabel(provider);
}

export function getCustomSetupDescription(provider: Pick<ApiProviderListItem, 'authMode' | 'displayName'>): string {
    switch (provider.authMode) {
        case 'OAUTH1':
        case 'OAUTH2':
            return `Enter the client ID and secret from your ${provider.displayName} app.`;
        case 'APP':
            return `Enter the app ID, link and private key from your ${provider.displayName} app.`;
        case 'MCP_OAUTH2':
            return 'Choose the scopes your users grant when they connect.';
        case 'MCP_OAUTH2_GENERIC':
            return 'Set the name, URI and logo your users see when they connect.';
        default:
            return 'Configure the integration before adding it.';
    }
}

export function countIntegrationsByProvider(integrations: { provider: string }[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const integration of integrations) {
        counts.set(integration.provider, (counts.get(integration.provider) ?? 0) + 1);
    }
    return counts;
}

export function isPopular(provider: Pick<ApiProviderListItem, 'categories'>): boolean {
    return provider.categories?.includes(POPULAR_CATEGORY) ?? false;
}

export function getVisibleCategories(provider: Pick<ApiProviderListItem, 'categories'>): string[] {
    return (provider.categories ?? []).filter((category) => category !== POPULAR_CATEGORY);
}

const CATEGORY_LABELS: Record<string, string> = {
    ats: 'ATS',
    cms: 'CMS',
    crm: 'CRM',
    'dev-tools': 'Dev Tools',
    'e-commerce': 'E-commerce',
    erp: 'ERP',
    hr: 'HR',
    iam: 'IAM',
    'knowledge-base': 'Knowledge Base',
    mcp: 'MCP'
};

export function getCategoryLabel(slug: string): string {
    return (
        CATEGORY_LABELS[slug] ??
        slug
            .split('-')
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ')
    );
}

export interface CategoryOption {
    slug: string;
    label: string;
    count: number;
}

export function listCategories(providers: Pick<ApiProviderListItem, 'categories'>[]): CategoryOption[] {
    const counts = new Map<string, number>();
    for (const provider of providers) {
        for (const category of getVisibleCategories(provider)) {
            counts.set(category, (counts.get(category) ?? 0) + 1);
        }
    }
    return [...counts.entries()].map(([slug, count]) => ({ slug, label: getCategoryLabel(slug), count })).sort((a, b) => a.label.localeCompare(b.label));
}

export function sortProviders<T extends Pick<ApiProviderListItem, 'displayName' | 'categories'>>(providers: T[], sort: CatalogSort): T[] {
    const byName = (a: T, b: T) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });
    if (sort === 'alphabetical') {
        return [...providers].sort(byName);
    }
    return [...providers].sort((a, b) => Number(isPopular(b)) - Number(isPopular(a)) || byName(a, b));
}

export function filterProviders<T extends Pick<ApiProviderListItem, 'categories' | 'instantSetup'>>(
    providers: T[],
    { category, instantOnly }: { category: string | null; instantOnly: boolean }
): T[] {
    return providers.filter(
        (provider) => (!category || (provider.categories?.includes(category) ?? false)) && (!instantOnly || provider.instantSetup !== null)
    );
}

export function isMcp(provider: Pick<ApiProviderListItem, 'categories'>): boolean {
    return provider.categories?.includes('mcp') ?? false;
}

export function formatFunctionCounts({ tools, syncs }: ApiProviderFunctionCounts): string | null {
    const parts = [tools > 0 && pluralize(tools, 'tool'), syncs > 0 && pluralize(syncs, 'sync')].filter((part) => typeof part === 'string');
    return parts.length > 0 ? parts.join(' · ') : null;
}

export function getCardMeta(provider: Pick<ApiProviderListItem, 'functionCounts' | 'categories'>): string {
    const functions = formatFunctionCounts(provider.functionCounts);
    if (functions) {
        return functions;
    }
    return isMcp(provider) ? 'All MCP tools' : 'No pre-built tools yet';
}

export function getInitials(displayName: string): string {
    const nameWithoutQualifier = displayName.replace(/\(.*?\)/g, '');
    const words = nameWithoutQualifier.match(/[A-Za-z0-9]+/g) ?? [];
    const initials = words.length > 1 ? `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}` : (words[0]?.slice(0, 2) ?? '');
    return initials.toUpperCase();
}

export function pluralize(count: number, singular: string): string {
    return `${count.toLocaleString('en-US')} ${count === 1 ? singular : `${singular}s`}`;
}
