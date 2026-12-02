import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useMeta } from '../hooks/useMeta';
import { usePermissions } from '../hooks/usePermissions';
import { useUser } from '../hooks/useUser';
import { useStore } from '../store';
import { pickStartingEnvironment } from '../utils/environments';

/**
 * Rendered at `/`. Redirects the user to the right starting route based on
 * auth state and environment — no UI of its own.
 */
export const Root: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();

    const showGettingStarted = useStore((state) => state.showGettingStarted);
    const env = useStore((state) => state.env);
    const { user, loading: isLoadingUser, error: userError } = useUser();
    const { data: metaData } = useMeta(!!user);
    const meta = metaData?.data;
    const { can } = usePermissions();

    useEffect(() => {
        if (isLoadingUser) {
            return;
        }
        if (userError || !user) {
            navigate('/signin');
            return;
        }
        if (!meta) {
            return;
        }

        // Land in an environment the user can access: the last one they used, else dev, else another one.
        // With none, PrivateRoute shows the unauthorized page.
        const target =
            pickStartingEnvironment(meta.environments, (environment) => can('environment:settings:read', environment), env)?.name ??
            meta.environments[0]?.name ??
            env;

        // showGettingStarted follows the stored env, which is still dev here when dev is the target.
        if (target === 'dev' && env === 'dev' && showGettingStarted && !meta.gettingStartedDismissed) {
            navigate('/dev/getting-started');
            return;
        }

        if (location.pathname === '/') {
            navigate(`/${target}`, { replace: true });
            return;
        }

        navigate(`/${target}/`);
    }, [isLoadingUser, userError, user, meta, can, location, env, navigate, showGettingStarted]);

    return null;
};
