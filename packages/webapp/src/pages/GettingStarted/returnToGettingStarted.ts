import { useLocation } from 'react-router-dom';

const RETURN_TO_GETTING_STARTED = 'returnToGettingStarted';

// One shared object, so memoised links that receive it don't re-render on every navigation.
const RETURN_STATE = Object.freeze({ [RETURN_TO_GETTING_STARTED]: true as const });

export function returnToGettingStartedState(): Record<typeof RETURN_TO_GETTING_STARTED, true> {
    return RETURN_STATE;
}

export function returnsToGettingStarted(state: unknown): boolean {
    return typeof state === 'object' && state !== null && (state as Record<string, unknown>)[RETURN_TO_GETTING_STARTED] === true;
}

export function useForwardGettingStarted(): Record<typeof RETURN_TO_GETTING_STARTED, true> | undefined {
    const location = useLocation();
    return returnsToGettingStarted(location.state) ? RETURN_STATE : undefined;
}
