import { describe, expect, it } from 'vitest';

import { DEFAULT_HIGH_CARDINALITY_DIMENSIONS, resolveHighCardinalityDimensions } from './highCardinalityDimensions.js';

describe('resolveHighCardinalityDimensions', () => {
    it('turns providerConfigKey and environmentId off by default', () => {
        expect(Object.fromEntries(resolveHighCardinalityDimensions({ overrides: {}, includeProviderConfigKey: false }))).toEqual({
            providerConfigKey: false,
            environmentId: false
        });
    });

    it('merges overrides over the defaults without removing any', () => {
        expect(
            Object.fromEntries(resolveHighCardinalityDimensions({ overrides: { environmentId: true, accountId: false }, includeProviderConfigKey: false }))
        ).toEqual({
            providerConfigKey: false,
            environmentId: true,
            accountId: false
        });
    });

    it('applies the deprecated flag before the overrides', () => {
        expect(resolveHighCardinalityDimensions({ overrides: {}, includeProviderConfigKey: true }).get('providerConfigKey')).toBe(true);
        expect(resolveHighCardinalityDimensions({ overrides: { providerConfigKey: false }, includeProviderConfigKey: true }).get('providerConfigKey')).toBe(
            false
        );
    });

    it('does not change the defaults', () => {
        resolveHighCardinalityDimensions({ overrides: { environmentId: true }, includeProviderConfigKey: true });
        expect(DEFAULT_HIGH_CARDINALITY_DIMENSIONS).toEqual({ providerConfigKey: false, environmentId: false });
    });
});
