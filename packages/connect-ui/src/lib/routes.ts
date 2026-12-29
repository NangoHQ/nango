import { createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router';

import { ErrorFallbackGlobal, RouteErrorFallback } from '@/components/ErrorFallback';
import { Layout } from '@/components/Layout';
import { useGlobal } from '@/lib/store';
import { Go } from '@/views/Go';
import { Home } from '@/views/Home';
import { IntegrationsList } from '@/views/IntegrationsList';

// A reload or copied link arrives with an empty store; `search: true` carries the token back to `Home`, which loads the session.
function requireSession() {
    if (!useGlobal.getState().session) {
        // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router redirects by catching the thrown object.
        throw redirect({ to: '/', search: true });
    }
}

// Only `Home` fetches the connect session, so on any other route nothing will deliver a theme.
function resolveThemeWithoutSession() {
    const { theme, setTheme } = useGlobal.getState();
    if (!theme) {
        setTheme('system');
    }
}

function beforeLoadWithSession() {
    requireSession();
    resolveThemeWithoutSession();
}

const rootRoute = createRootRoute({
    component: Layout,
    errorComponent: ErrorFallbackGlobal
});

export const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: Home
});

export const integrationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/integrations',
    beforeLoad: beforeLoadWithSession,
    component: IntegrationsList
});

export const goRouter = createRoute({
    getParentRoute: () => rootRoute,
    path: '/go',
    beforeLoad: beforeLoadWithSession,
    component: Go
});

export const routeTree = rootRoute.addChildren([indexRoute, integrationsRoute, goRouter]);

// With a relative base (vite `base: './'`) the basepath can't come from import.meta.env.BASE_URL.
// The document always loads at the base root or a depth-1 route, so '.' resolves to the base path.
export function basepathFromDocumentBaseURI(baseURI: string): string | undefined {
    const pathname = new URL('.', baseURI).pathname;
    return pathname === '/' ? undefined : pathname.replace(/\/$/, '');
}

export const router = createRouter({
    routeTree,
    basepath: basepathFromDocumentBaseURI(document.baseURI),
    defaultErrorComponent: RouteErrorFallback
});
