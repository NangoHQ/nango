import { describe, expect, it } from 'vitest';

import { returnsToGettingStarted, returnToGettingStartedState } from './returnToGettingStarted';

describe('returnsToGettingStarted', () => {
    it('is true for the state Getting Started sets, alone or merged into another state', () => {
        expect(returnsToGettingStarted(returnToGettingStartedState())).toBe(true);
        expect(returnsToGettingStarted({ playgroundDraft: { text: 'hi', env: 'dev' }, ...returnToGettingStartedState() })).toBe(true);
    });

    it('is false for no state or any other state', () => {
        expect(returnsToGettingStarted(null)).toBe(false);
        expect(returnsToGettingStarted(undefined)).toBe(false);
        expect(returnsToGettingStarted({ returnToPlayground: true })).toBe(false);
        expect(returnsToGettingStarted({ returnToGettingStarted: 'yes' })).toBe(false);
    });
});
