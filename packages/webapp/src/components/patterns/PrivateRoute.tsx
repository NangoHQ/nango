import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { useFocusMainOnNavigation } from '../../hooks/useFocusMainOnNavigation';
import { useMeta } from '../../hooks/useMeta';
import { usePermissions } from '../../hooks/usePermissions';
import { useUser } from '../../hooks/useUser';
import PageEnvironmentUnauthorized from '../../pages/PageEnvironmentUnauthorized';
import PageNotFound from '../../pages/PageNotFound';
import { useStore } from '../../store';
import { pickStartingEnvironment } from '../../utils/environments';
import { isNonEnvPath, signinPathWithNext } from '../../utils/routes';

export const PrivateRoute: React.FC = () => {
    const { user, loading: loadingUser, error: userError } = useUser();
    const { data } = useMeta(!!user);
    const meta = data?.data;
    const [notFoundEnv, setNotFoundEnv] = useState(false);
    const [unauthorizedEnv, setUnauthorizedEnv] = useState(false);
    const [ready, setReady] = useState(false);
    const { can } = usePermissions();
    const location = useLocation();
    useFocusMainOnNavigation();

    const env = useStore((state) => state.env);
    const setStoredEnvs = useStore((state) => state.setEnvs);
    const setBaseUrl = useStore((state) => state.setBaseUrl);
    const setDebugMode = useStore((state) => state.setDebugMode);
    const setEnv = useStore((state) => state.setEnv);

    useEffect(() => {
        if (!meta) {
            return;
        }

        setStoredEnvs(meta.environments);
        setBaseUrl(meta.baseUrl);
        setDebugMode(meta.debugMode);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [meta]);

    useEffect(() => {
        // The env check below reads the user's grants; deciding before they land bounces the user.
        if (!meta || !user) {
            return;
        }

        const nonEnvPath = isNonEnvPath(location.pathname);

        let currentEnv = env;

        // sync path with datastore (skip for non-env-specific pages — env comes from the store, not the URL)
        if (!nonEnvPath) {
            const pathSplit = location.pathname.split('/');
            if (pathSplit.length > 0 && env !== pathSplit[1]) {
                currentEnv = pathSplit[1];
            }
        }

        const matchedEnv = meta.environments.find(({ name }) => name === currentEnv);
        // Where to send the user when the requested env is missing or off-limits, so the back home button works.
        // Prefer the env the user was last in (still in the store when the URL names another), as Root does.
        // Self-hosted may have no dev, and a limited user may not have access to it.
        const fallbackEnv = (exclude?: string) =>
            pickStartingEnvironment(
                meta.environments.filter(({ name }) => name !== exclude),
                (environment) => can('environment:settings:read', environment),
                env
            )?.name ?? meta.environments[0].name;

        // The store set does not match available envs
        if (!matchedEnv) {
            setEnv(fallbackEnv());

            // Only show the not-found page for env-specific paths
            setNotFoundEnv(!nonEnvPath);
        } else if (!can('environment:settings:read', matchedEnv)) {
            setEnv(fallbackEnv(currentEnv));
            // Only show the unauthorized page for env-specific paths
            setUnauthorizedEnv(!nonEnvPath);
            setNotFoundEnv(false);
        } else {
            setEnv(currentEnv);
            setUnauthorizedEnv(false);
            setNotFoundEnv(false);
        }

        // it's ready when datastore and path are finally reconciliated
        setReady(true);
    }, [meta, env, setEnv, can, user, location.pathname]);

    if (loadingUser) {
        return null;
    }
    if (!user) {
        if (userError) {
            // Only a missing user goes to /signin. SignedOutRoute sends a loaded user straight back, and the two loop.
            return <Navigate to={signinPathWithNext(location)} replace />;
        }
        return null;
    }
    if (!meta || !ready) {
        return null;
    }

    if (notFoundEnv) {
        return <PageNotFound />;
    }

    if (unauthorizedEnv) {
        return <PageEnvironmentUnauthorized />;
    }

    return <Outlet />;
};
