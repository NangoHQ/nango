import { describe, expect, it } from 'vitest';

import { pickStartingEnvironment } from './environments';

const prod = { name: 'prod', is_production: true };
const dev = { name: 'dev', is_production: false };
const alpha = { name: 'alpha', is_production: false };
const staging = { name: 'staging', is_production: false };
// The dashboard lists environments by name.
const environments = [alpha, dev, prod, staging];

const only =
    (...names: string[]) =>
    (environment: { name: string }) =>
        names.includes(environment.name);

describe('pickStartingEnvironment', () => {
    it('keeps the preferred environment when the user can access it', () => {
        expect(pickStartingEnvironment(environments, only('prod', 'dev'), 'prod')).toBe(prod);
    });

    it('prefers dev when the preferred environment is off-limits', () => {
        expect(pickStartingEnvironment(environments, only('dev', 'alpha', 'prod'), 'staging')).toBe(dev);
    });

    // A member limited to a new environment must not land on dev.
    it('falls back to another non-production environment when dev is off-limits', () => {
        expect(pickStartingEnvironment(environments, only('staging', 'prod'), 'dev')).toBe(staging);
    });

    it('uses production only when no non-production environment is accessible', () => {
        expect(pickStartingEnvironment(environments, only('prod'), 'dev')).toBe(prod);
    });

    it('returns null when the user can access nothing', () => {
        expect(pickStartingEnvironment(environments, () => false, 'dev')).toBeNull();
    });

    it('handles an account without dev, as self-hosted can be', () => {
        expect(pickStartingEnvironment([prod, staging], () => true, null)).toBe(staging);
    });
});
