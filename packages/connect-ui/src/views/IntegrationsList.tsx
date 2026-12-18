import { QueryErrorResetBoundary, queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight, CircleAlert, Inbox, Search, SearchX } from 'lucide-react';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useEffectOnce } from 'react-use';

import { InputGroup, InputGroupAddon, InputGroupInput } from '@nangohq/design-system';

import { BoundaryErrorFallback } from '@/components/ErrorFallback';
import { LoadingView } from '@/components/LoadingView';
import { Screen } from '@/components/Screen';
import { IconTile } from '@/components/Tile';
import { APIError, getIntegrations, getProvider } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useGlobal } from '@/lib/store';
import { telemetry } from '@/lib/telemetry';

import type { TranslationKey } from '@/lib/i18n/context';
import type { ApiPublicIntegration, AuthModeType, GetConnectProvider } from '@nangohq/types';

function providerQuery(provider: string) {
    return queryOptions({ queryKey: ['provider', provider], queryFn: () => getProvider({ provider }) });
}

export const IntegrationsList: React.FC = () => {
    return (
        <QueryErrorResetBoundary>
            {({ reset }) => (
                <ErrorBoundary FallbackComponent={BoundaryErrorFallback} onReset={reset}>
                    <Suspense fallback={<LoadingView />}>
                        <Integrations />
                    </Suspense>
                </ErrorBoundary>
            )}
        </QueryErrorResetBoundary>
    );
};

const Integrations: React.FC = () => {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const { t } = useI18n();
    const store = useGlobal();
    const { data } = useSuspenseQuery({ queryKey: ['integrations'], queryFn: getIntegrations });
    const [query, setQuery] = useState('');
    const [providerError, setProviderError] = useState<Error | null>(null);

    const isSingleIntegration = data.data.length === 1 && store.session?.allowed_integrations?.length === 1;
    useEffect(() => {
        async function call() {
            const integration = data.data[0];
            const provider = await queryClient.fetchQuery(providerQuery(integration.provider));
            store.set(provider.data, integration);
            await navigate({ to: '/go', search: true });
        }
        if (isSingleIntegration) {
            store.setIsSingleIntegration(true);
            call().catch((err: unknown) => setProviderError(err instanceof Error ? err : new Error(String(err))));
        }
    }, [data, store.session]);

    if (providerError) {
        throw providerError;
    }

    useEffectOnce(() => {
        if (isSingleIntegration) {
            return;
        }
        telemetry('view:list');
    });

    const filtered = useMemo<ApiPublicIntegration[]>(() => {
        const needle = query.trim().toLowerCase();
        if (!needle) {
            return data.data;
        }
        return data.data.filter((integration) => displayName(integration).toLowerCase().includes(needle));
    }, [data, query]);

    if (data.data.length <= 0) {
        return (
            <Screen
                centered
                description={t('integrationsList.noIntegrationsDescription')}
                tile={<IconTile icon={Inbox} />}
                title={t('integrationsList.noIntegrations')}
            />
        );
    }

    if (isSingleIntegration) {
        return <LoadingView />;
    }

    return (
        <Screen fill description={t('integrationsList.description')} title={t('integrationsList.title')}>
            <div className="shrink-0">
                <InputGroup>
                    <InputGroupAddon>
                        <Search aria-hidden="true" />
                    </InputGroupAddon>
                    <InputGroupInput
                        aria-label={t('integrationsList.search')}
                        placeholder={t('integrationsList.search')}
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                </InputGroup>
            </div>
            {filtered.length > 0 ? (
                <ul className="min-h-0 flex flex-col rounded-ds-xs border-ds-hairline border-border-default divide-y-[0.5px] divide-border-default overflow-y-auto">
                    {filtered.map((integration) => (
                        <li key={integration.unique_key}>
                            <Integration integration={integration} />
                        </li>
                    ))}
                </ul>
            ) : (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 px-6 pb-16 text-center">
                    <div className="pb-1.5">
                        <div className="size-10 flex items-center justify-center rounded-ds-sm border-ds-hairline border-border-default bg-surface-panel">
                            <SearchX aria-hidden="true" className="size-[18px] text-icon-secondary" />
                        </div>
                    </div>
                    <p className="type-text-medium-md text-text-strong">{t('integrationsList.noResults', { query: query.trim() })}</p>
                    <p className="type-text-regular-sm text-text-secondary">{t('integrationsList.noResultsDescription')}</p>
                </div>
            )}
        </Screen>
    );
};

function displayName(integration: ApiPublicIntegration): string {
    return integration.display_name || integration.provider;
}

function authModeLabelKey(authMode: AuthModeType | undefined): TranslationKey | null {
    switch (authMode) {
        case 'OAUTH1':
        case 'OAUTH2':
        case 'MCP_OAUTH2':
        case 'MCP_OAUTH2_GENERIC':
        case 'CUSTOM':
            return 'integrationsList.authOAuth';
        case 'API_KEY':
            return 'integrationsList.authApiKey';
        case 'BASIC':
            return 'integrationsList.authBasic';
        case 'APP':
        case 'INSTALL_PLUGIN':
            return 'integrationsList.authApp';
        case 'OAUTH2_CC':
        case 'TBA':
        case 'JWT':
        case 'BILL':
        case 'TWO_STEP':
        case 'SIGNATURE':
        case 'AWS_SIGV4':
            return 'integrationsList.authCredentials';
        default:
            return null;
    }
}

const Integration: React.FC<{ integration: ApiPublicIntegration }> = ({ integration }) => {
    const queryClient = useQueryClient();
    const store = useGlobal();
    const navigate = useNavigate();
    const { t } = useI18n();
    const authModeKey = authModeLabelKey(integration.auth_mode);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function triggerAuth() {
        setLoading(true);

        let provider: GetConnectProvider['Success'] | undefined;
        try {
            provider = await queryClient.fetchQuery(providerQuery(integration.provider));
        } catch (err) {
            if (err instanceof APIError) {
                setError(() => {
                    // Trick to catch async error in the global state
                    throw err;
                });
                return;
            }
            setError(t('integrationsList.error'));
            setLoading(false);
            return;
        }

        telemetry('click:integration', { integration: integration.unique_key });
        store.set(provider.data, integration);
        setLoading(false);
        await navigate({ to: '/go', search: true });
    }

    const onClick: React.MouseEventHandler<HTMLButtonElement> = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (loading) {
            return;
        }

        void triggerAuth();
    };

    return (
        <button
            aria-label={t('integrationsList.connectTo', { provider: displayName(integration) })}
            className="group w-full flex flex-col gap-2 py-2 pl-2 pr-4 text-left bg-surface-panel hover:bg-surface-panel-muted hover:shadow-container-panel hover:relative cursor-pointer outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--focus-ring-default)] focus-visible:relative"
            type="button"
            onClick={onClick}
        >
            <div className="flex items-center gap-4 w-full">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                    <div className="size-[38px] shrink-0 flex items-center justify-center rounded-ds-xs bg-white">
                        <img alt="" className="size-6 object-contain" src={integration.logo} />
                    </div>
                    <div className="flex flex-col min-w-0">
                        <span className="text-ds-sm font-ds-medium text-text-strong truncate">{displayName(integration)}</span>
                        {authModeKey && <span className="text-ds-xs text-text-secondary truncate">{t(authModeKey)}</span>}
                    </div>
                </div>
                <ArrowRight aria-hidden="true" className="size-3 shrink-0 text-icon-secondary group-hover:text-icon-default" />
            </div>
            {error && (
                <div className="flex items-center gap-2 text-ds-xs text-text-danger">
                    <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" /> {error}
                </div>
            )}
        </button>
    );
};
