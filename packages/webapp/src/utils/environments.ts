/** The canonical name of the production environment. */
export const PROD_ENVIRONMENT_NAME = 'prod';

const DEV_ENVIRONMENT_NAME = 'dev';

/**
 * The environment to land a user in: the preferred one if they can access it, otherwise the first they can access,
 * trying `dev` first, then other non-production environments, then production. Null when they can access none.
 */
export function pickStartingEnvironment<T extends { name: string; is_production: boolean }>(
    environments: readonly T[],
    canAccess: (environment: T) => boolean,
    preferred?: string | null
): T | null {
    const accessible = environments.filter(canAccess);
    const rank = (environment: T) => (environment.name === DEV_ENVIRONMENT_NAME ? 0 : environment.is_production ? 2 : 1);
    return accessible.find(({ name }) => name === preferred) ?? [...accessible].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
