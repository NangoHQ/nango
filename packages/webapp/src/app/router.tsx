import { Navigate, useLocation, useParams } from 'react-router-dom';

import { PrivateRoute } from '@/components/patterns/PrivateRoute';
import { RouteErrorPage } from '@/components/patterns/RouteErrorPage';
import { SignedOutRoute } from '@/components/patterns/SignedOutRoute';
import { Claim } from '@/pages/Account/Claim/Claim';
import { ClaimError } from '@/pages/Account/Claim/ClaimError';
import { EmailVerified } from '@/pages/Account/EmailVerified';
import ForgotPassword from '@/pages/Account/ForgotPassword';
import { InviteSignup } from '@/pages/Account/InviteSignup';
import { ManagedEmailVerification } from '@/pages/Account/ManagedEmailVerification';
import { MFALogin } from '@/pages/Account/MFALogin';
import ResetPassword from '@/pages/Account/ResetPassword';
import { Signin } from '@/pages/Account/Signin';
import { Signup } from '@/pages/Account/Signup';
import { VerifyEmail } from '@/pages/Account/VerifyEmail';
import { VerifyEmailByExpiredToken } from '@/pages/Account/VerifyEmailByExpiredToken';
import { AgentPlayground } from '@/pages/AgentPlayground/Show';
import { AccountApiKeysShow } from '@/pages/ApiKeys/Show';
import { AuditShow } from '@/pages/Audit/Show';
import { ProviderBreadcrumb } from '@/pages/Catalog/components/ProviderBreadcrumb';
import { CatalogProviderShow } from '@/pages/Catalog/ProviderShow';
import { CatalogShow } from '@/pages/Catalog/Show';
import { AuthTab as ConnectionAuthTab } from '@/pages/Connection/components/AuthTab';
import { RecordsTab as ConnectionRecordsTab } from '@/pages/Connection/components/RecordsTab';
import { SettingsTab as ConnectionSettingsTab } from '@/pages/Connection/components/SettingsTab';
import { SyncsTab as ConnectionSyncsTab } from '@/pages/Connection/components/SyncsTab';
import { ConnectionCreate } from '@/pages/Connection/Create';
import { ConnectionCreateLegacy } from '@/pages/Connection/CreateLegacy';
import { ConnectionList } from '@/pages/Connection/List';
import { ConnectionShow } from '@/pages/Connection/Show';
import { ShowRecordModel as ConnectionShowRecordModel } from '@/pages/Connection/ShowRecordModel';
import { EnvironmentSettings } from '@/pages/Environment/Settings/Show';
import { AgentGettingStarted } from '@/pages/GettingStarted/AgentGettingStarted';
import { getFeatures } from '@/pages/Homepage/metrics';
import { Homepage } from '@/pages/Homepage/Show';
import { InstallationShow } from '@/pages/Installation/Show';
import { CreateIntegration } from '@/pages/Integrations/Create';
import { ShowIntegration } from '@/pages/Integrations/providerConfigKey/Show';
import { IntegrationsList } from '@/pages/Integrations/Show';
import { LogsShow } from '@/pages/Logs/Show';
import { NotFound } from '@/pages/NotFound';
import { OAuthConsent } from '@/pages/OAuth/Consent';
import { AccountDiscovery } from '@/pages/Onboarding/AccountDiscovery';
import { HearAboutUs } from '@/pages/Onboarding/HearAboutUs';
import { Root } from '@/pages/Root';
import { TeamBilling } from '@/pages/Team/Billing/Show';
import { TeamSettingsPage } from '@/pages/Team/Settings';
import { Enable2FA } from '@/pages/User/Enable2FA';
import { UserSettings } from '@/pages/User/Settings';
import { useStore } from '@/store';
import { globalEnv } from '@/utils/env';
import { sentryCreateBrowserRouter } from '@/utils/sentry';

import type { BreadcrumbHandle } from '@/hooks/useBreadcrumbs';
import type { RouteObject } from 'react-router-dom';

const GettingStartedRoute = () => {
    const showGettingStarted = useStore((state) => state.showGettingStarted);

    if (!showGettingStarted) {
        return <Navigate to="/" replace />;
    }

    return <AgentGettingStarted />;
};

const RedirectPreservingLocation = ({ to }: { to: string }) => {
    const location = useLocation();
    return <Navigate to={{ pathname: to, search: location.search, hash: location.hash }} replace />;
};

const RedirectToEnvironmentSettings = () => {
    const storeEnv = useStore((state) => state.env);
    const location = useLocation();
    const { env = storeEnv, section, subPath } = useParams();
    const pathname = ['', env, 'environment-settings', section, subPath].filter((segment) => segment !== undefined).join('/');
    return <Navigate to={{ pathname, search: location.search, hash: location.hash }} replace />;
};

const RedirectWithEnv = ({ path }: { path: string }) => {
    const env = useStore((state) => state.env);
    const params = useParams<Record<string, string>>();

    const pathWithParams = Object.entries(params)
        .filter(([_, value]) => value !== undefined)
        .reduce((acc, [key, value]) => acc.replace(`:${key}`, value!), path);

    return <Navigate to={`/${env}/${pathWithParams}`} replace />;
};

const legacyConnectionTabByHash = {
    '#auth': 'auth',
    '#syncs': 'syncs',
    '#records': 'records',
    '#settings': 'settings'
} as const;

const RedirectLegacyFunctionPage = () => {
    const { env, providerConfigKey, functionName } = useParams();
    const location = useLocation();
    const next = new URLSearchParams();
    if (functionName) {
        next.set('function', functionName);
    }
    const type = new URLSearchParams(location.search).get('type');
    const typeFilter = type === 'action' ? 'tool' : type === 'sync' || type === 'on-event' ? type : undefined;
    if (typeFilter) {
        next.set('type', typeFilter);
    }

    const search = next.toString();
    return <Navigate to={{ pathname: `/${env}/integrations/${providerConfigKey}/functions`, search: search ? `?${search}` : '' }} replace />;
};

const RedirectToAddIntegration = () => {
    const { env, provider } = useParams();
    const location = useLocation();

    return (
        <Navigate
            to={{ pathname: `/${env}/catalog/${encodeURIComponent(provider ?? '')}/add`, search: location.search, hash: location.hash }}
            state={location.state as unknown}
            replace
        />
    );
};

const ConnectionIndexRedirect = () => {
    const location = useLocation();
    const targetTab = legacyConnectionTabByHash[location.hash.toLowerCase() as keyof typeof legacyConnectionTabByHash] ?? 'auth';

    return <Navigate to={{ pathname: targetTab, search: location.search }} replace />;
};

const authRoutes = (() => {
    if (!globalEnv.features.auth && !globalEnv.features.managedAuth) {
        return [];
    }

    const signedOutOnlyRoutes: RouteObject[] = [
        {
            path: '/signin',
            element: <Signin />
        },
        {
            path: '/signin/mfa',
            element: <MFALogin />
        }
    ];
    const alwaysOpenRoutes: RouteObject[] = [];

    if (globalEnv.features.managedAuth) {
        signedOutOnlyRoutes.push({
            path: '/signin/verify',
            element: <ManagedEmailVerification />
        });
    }

    if (globalEnv.features.auth) {
        signedOutOnlyRoutes.push({
            path: '/signup',
            element: <Signup />
        });

        // An invite or reset link can be for a different account than the one signed in.
        alwaysOpenRoutes.push(
            {
                path: '/signup/:token',
                element: <InviteSignup />
            },
            {
                path: '/forgot-password',
                element: <ForgotPassword />
            },
            {
                path: '/reset-password/:token',
                element: <ResetPassword />
            },
            {
                path: '/verify-email/:uuid',
                element: <VerifyEmail />
            },
            {
                path: '/verify-email/expired/:token',
                element: <VerifyEmailByExpiredToken />
            },
            {
                path: '/signup/verification/:token',
                element: <EmailVerified />
            },
            // A signed-in user can open a claim link: the page explains why they can't claim.
            {
                path: '/claim/error',
                element: <ClaimError />
            },
            {
                path: '/claim/:token',
                element: <Claim />
            }
        );
    }

    return [{ element: <SignedOutRoute />, children: signedOutOnlyRoutes }, ...alwaysOpenRoutes];
})();

const routes: RouteObject[] = [
    {
        path: '/oauth/consent/:uid/review',
        element: <OAuthConsent />
    },
    {
        path: '/',
        element: <Root />
    },
    {
        element: <PrivateRoute />,
        children: [
            {
                path: 'dev/getting-started',
                element: <GettingStartedRoute />,
                handle: { breadcrumb: 'Getting started' } as BreadcrumbHandle
            },
            {
                path: '/onboarding/hear-about-us',
                element: <HearAboutUs />
            },
            {
                path: '/onboarding/account-discovery',
                element: <AccountDiscovery />
            },
            {
                path: '/team',
                element: <TeamSettingsPage />,
                handle: { breadcrumb: 'Team settings' } as BreadcrumbHandle
            },
            {
                path: '/api-keys',
                element: <AccountApiKeysShow />,
                handle: { breadcrumb: 'Account API keys' } as BreadcrumbHandle
            },
            {
                path: '/profile',
                handle: { breadcrumb: 'Profile settings' } as BreadcrumbHandle,
                children: [
                    {
                        index: true,
                        element: <UserSettings />
                    },
                    {
                        path: 'enable-2fa',
                        element: <Enable2FA />,
                        handle: { breadcrumb: 'Enable 2FA' } as BreadcrumbHandle
                    }
                ]
            },
            {
                path: '/team/billing',
                element: <TeamBilling />,
                handle: { breadcrumb: 'Billing & usage' } as BreadcrumbHandle
            },
            {
                path: '/team/audit',
                element: <AuditShow />,
                handle: { breadcrumb: 'Audit trail' } as BreadcrumbHandle
            },
            {
                path: '/team/installation',
                element: <InstallationShow />,
                handle: { breadcrumb: 'Installation info' } as BreadcrumbHandle
            },
            {
                path: '/:env',
                children: [
                    {
                        handle: { breadcrumb: 'Metrics' } as BreadcrumbHandle,
                        children: [
                            { index: true, element: <Homepage /> },
                            {
                                path: 'metrics/:metric',
                                element: <Homepage />,
                                handle: {
                                    breadcrumb: (params) => getFeatures(params['env'] ?? '').find((feature) => feature.key === params['metric'])?.title
                                } as BreadcrumbHandle
                            }
                        ]
                    },
                    {
                        path: 'catalog',
                        handle: { breadcrumb: 'Catalog' } as BreadcrumbHandle,
                        children: [
                            {
                                index: true,
                                element: <CatalogShow />
                            },
                            {
                                path: ':provider',
                                handle: {
                                    breadcrumb: (params) => (params.provider ? <ProviderBreadcrumb provider={params.provider} /> : 'Provider')
                                } as BreadcrumbHandle,
                                children: [
                                    {
                                        index: true,
                                        element: <CatalogProviderShow />
                                    },
                                    {
                                        path: 'add',
                                        element: <CreateIntegration />,
                                        handle: { breadcrumb: 'Add integration' } as BreadcrumbHandle
                                    }
                                ]
                            }
                        ]
                    },
                    {
                        path: 'integrations',
                        handle: { breadcrumb: 'Integrations' } as BreadcrumbHandle,
                        children: [
                            {
                                index: true,
                                element: <IntegrationsList />
                            },
                            {
                                path: 'create',
                                children: [
                                    {
                                        index: true,
                                        element: <Navigate to="../../catalog" replace />
                                    },
                                    {
                                        path: ':provider',
                                        element: <RedirectToAddIntegration />
                                    }
                                ]
                            },
                            {
                                path: ':providerConfigKey',
                                handle: {
                                    breadcrumb: (params) => params.providerConfigKey || 'Integration'
                                } as BreadcrumbHandle,
                                children: [
                                    {
                                        index: true,
                                        element: <ShowIntegration />
                                    },
                                    {
                                        path: 'functions/:functionName',
                                        element: <RedirectLegacyFunctionPage />
                                    },
                                    {
                                        path: 'templates',
                                        element: <Navigate to=".." replace />
                                    },
                                    {
                                        path: '*',
                                        element: <ShowIntegration />
                                    }
                                ]
                            }
                        ]
                    },
                    {
                        path: 'integration/:providerConfigKey',
                        element: <RedirectWithEnv path="integrations/:providerConfigKey" />
                    },
                    {
                        path: 'connections',
                        handle: { breadcrumb: 'Connections' } as BreadcrumbHandle,
                        children: [
                            {
                                index: true,
                                element: <ConnectionList />
                            },
                            {
                                path: 'create',
                                element: <ConnectionCreate />,
                                handle: { breadcrumb: 'Add test connection' } as BreadcrumbHandle
                            },
                            {
                                path: 'create-legacy',
                                element: <ConnectionCreateLegacy />,
                                handle: { breadcrumb: 'Create Connection (Legacy)' } as BreadcrumbHandle
                            },
                            {
                                path: ':providerConfigKey/:connectionId',
                                handle: { breadcrumb: (params) => params.connectionId || 'Connection' } as BreadcrumbHandle,
                                element: <ConnectionShow />,
                                children: [
                                    {
                                        index: true,
                                        element: <ConnectionIndexRedirect />
                                    },
                                    {
                                        path: 'auth',
                                        element: <ConnectionAuthTab />
                                    },
                                    {
                                        path: 'syncs',
                                        element: <ConnectionSyncsTab />
                                    },
                                    {
                                        path: 'records',
                                        // Only a crumb when a model is open, so it links back to the records list
                                        handle: { breadcrumb: (params) => (params.model ? 'Records' : undefined) } as BreadcrumbHandle,
                                        children: [
                                            {
                                                index: true,
                                                element: <ConnectionRecordsTab />
                                            },
                                            {
                                                path: ':model',
                                                element: <ConnectionShowRecordModel />,
                                                handle: {
                                                    breadcrumb: (params, searchParams) => {
                                                        if (!params.model) {
                                                            return 'Model';
                                                        }
                                                        const variant = searchParams.get('variant');
                                                        return variant ? `${params.model} (${variant})` : params.model;
                                                    }
                                                } as BreadcrumbHandle
                                            }
                                        ]
                                    },
                                    {
                                        path: 'settings',
                                        element: <ConnectionSettingsTab />
                                    }
                                ]
                            }
                        ]
                    },
                    {
                        path: 'logs',
                        element: <LogsShow />,
                        handle: { breadcrumb: 'Logs' } as BreadcrumbHandle
                    },
                    {
                        path: 'activity',
                        element: <RedirectWithEnv path="logs" />
                    },
                    {
                        path: 'playground',
                        children: [
                            { index: true, element: <Navigate to="agent" replace /> },
                            {
                                path: 'agent',
                                element: <AgentPlayground />,
                                handle: { breadcrumb: 'Agent Playground' } as BreadcrumbHandle
                            }
                        ]
                    },
                    {
                        // Explicit params, not a `/*` splat: Sentry's route naming recurses forever on splat routes.
                        path: 'environment-settings',
                        handle: { breadcrumb: 'Environment settings' } as BreadcrumbHandle,
                        children: [
                            { index: true, element: <EnvironmentSettings /> },
                            { path: ':section', element: <EnvironmentSettings /> },
                            { path: ':section/:subPath', element: <EnvironmentSettings /> }
                        ]
                    },
                    {
                        path: 'project-settings',
                        element: <RedirectToEnvironmentSettings />
                    },
                    // Backward compat redirects for old env-prefixed URLs
                    {
                        path: 'account-settings',
                        element: <RedirectPreservingLocation to="/team" />
                    },
                    {
                        path: 'team-settings',
                        element: <RedirectPreservingLocation to="/team" />
                    },
                    {
                        path: 'user-settings',
                        element: <RedirectPreservingLocation to="/profile" />
                    },
                    {
                        path: 'team/billing',
                        element: <RedirectPreservingLocation to="/team/billing" />
                    }
                ]
            }
        ]
    },
    {
        path: '/environment-settings',
        children: [
            { index: true, element: <RedirectToEnvironmentSettings /> },
            { path: ':section', element: <RedirectToEnvironmentSettings /> },
            { path: ':section/:subPath', element: <RedirectToEnvironmentSettings /> }
        ]
    },
    {
        path: '/account-settings',
        element: <RedirectPreservingLocation to="/team" />
    },
    {
        path: '/account',
        element: <RedirectPreservingLocation to="/team" />
    },
    {
        path: '/team-settings',
        element: <RedirectPreservingLocation to="/team" />
    },
    {
        path: '/user-settings',
        element: <RedirectPreservingLocation to="/profile" />
    },
    {
        path: '/user-settings/enable-2fa',
        element: <RedirectPreservingLocation to="/profile/enable-2fa" />
    },
    {
        path: '/billing',
        element: <RedirectPreservingLocation to="/team/billing" />
    },
    {
        path: '/hn-demo',
        element: <Navigate to={'/signup'} />
    },
    ...authRoutes,
    {
        path: '*',
        element: <NotFound />
    }
];

export const router = sentryCreateBrowserRouter([{ errorElement: <RouteErrorPage />, children: routes }]);
