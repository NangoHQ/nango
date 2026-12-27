import * as z from 'zod';

/**
 * Metric dimensions that are high cardinality, and whether each is sent by default.
 * NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS is merged over this: it can switch these on or off and add more, but not remove one.
 */
export const DEFAULT_HIGH_CARDINALITY_DIMENSIONS: Readonly<Record<string, boolean>> = Object.freeze({
    providerConfigKey: false,
    environmentId: false
});

/**
 * Validates NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS: a JSON object of dimension name to whether it is sent,
 * e.g. {"environmentId": true}. Unset or empty means no overrides.
 */
export const highCardinalityDimensionsSchema = z
    .string()
    .optional()
    .transform((s, ctx) => {
        if (s === undefined || s.trim() === '') {
            return {};
        }
        try {
            return JSON.parse(s) as unknown;
        } catch {
            ctx.addIssue('NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS must be a valid JSON object of dimension name to boolean');
            return z.NEVER;
        }
    })
    .pipe(z.record(z.string().min(1), z.boolean()));

/**
 * Which high-cardinality dimensions are sent: the defaults, then the deprecated
 * NANGO_METRICS_INCLUDE_PROVIDER_CONFIG_KEY flag, then the NANGO_METRICS_HIGH_CARDINALITY_DIMENSIONS overrides.
 */
export function resolveHighCardinalityDimensions({
    overrides,
    includeProviderConfigKey
}: {
    overrides: Record<string, boolean>;
    includeProviderConfigKey: boolean;
}): ReadonlyMap<string, boolean> {
    return new Map(
        Object.entries({
            ...DEFAULT_HIGH_CARDINALITY_DIMENSIONS,
            ...(includeProviderConfigKey ? { providerConfigKey: true } : {}),
            ...overrides
        })
    );
}
