/** The canonical name of the production environment. */
export const PROD_ENVIRONMENT_NAME = 'prod';

const DEV_ENVIRONMENT_NAME = 'dev';

/** The preferred env if accessible, else dev, other non-prod, then prod. Null if none. */
export function pickStartingEnvironment<T extends { name: string; is_production: boolean }>(
    environments: readonly T[],
    canAccess: (environment: T) => boolean,
    preferred?: string | null
): T | null {
    const accessible = environments.filter(canAccess);
    const rank = (environment: T) => (environment.name === DEV_ENVIRONMENT_NAME ? 0 : environment.is_production ? 2 : 1);
    return accessible.find(({ name }) => name === preferred) ?? [...accessible].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
