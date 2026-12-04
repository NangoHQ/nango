import { afterEach, describe, expect, it, vi } from 'vitest';

import { listCatalogEntries } from './actions.js';
import { findCatalogFunctions, getCatalogSyncLocation } from './functions.js';
import { catalogStore } from './store.js';

import type { CatalogFileLocation } from '@nangohq/types';

const getEntry = catalogStore.getEntry.bind(catalogStore);

/** Serves a provider's real catalog entry with `location` set on one of its syncs, or removed from it. */
function setSyncLocation(provider: string, name: string, location: CatalogFileLocation | undefined): void {
    const entry = getEntry(provider);
    if (!entry?.syncs.some((sync) => sync.name === name)) {
        throw new Error(`Expected a catalog sync fixture ${provider}/${name}`);
    }
    const patched = { ...entry, syncs: entry.syncs.map((sync) => (sync.name === name ? { ...sync, location } : sync)) };
    vi.spyOn(catalogStore, 'getEntry').mockImplementation((key) => (key === provider ? patched : getEntry(key)));
}

const ISSUES_LOCATION = { js: 'templates-zero/github/syncs/issues/a1b2c3.cjs', ts: 'templates-zero/github/syncs/issues/a1b2c3.ts' };
const BASES_LOCATION = { js: 'templates-zero/airtable/syncs/bases/d4e5f6.cjs', ts: 'templates-zero/airtable/syncs/bases/d4e5f6.ts' };

afterEach(() => {
    vi.restoreAllMocks();
});

describe('getCatalogSyncLocation', () => {
    it("returns a sync's location from the catalog", () => {
        setSyncLocation('github', 'issues', ISSUES_LOCATION);
        expect(getCatalogSyncLocation('github', 'issues')).toStrictEqual(ISSUES_LOCATION);
    });

    it("returns an alias's location as written, pointing at its target's files", () => {
        setSyncLocation('airtable-pat', 'bases', BASES_LOCATION);
        expect(getCatalogSyncLocation('airtable-pat', 'bases')).toStrictEqual(BASES_LOCATION);
    });

    it('returns null for syncs without a location, and for unknown providers or syncs', () => {
        setSyncLocation('github', 'issues', undefined);
        expect(getCatalogSyncLocation('github', 'issues')).toBeNull();
        expect(getCatalogSyncLocation('github', 'this-sync-does-not-exist')).toBeNull();
        expect(getCatalogSyncLocation('this-provider-does-not-exist', 'issues')).toBeNull();
    });
});

describe('findCatalogFunctions', () => {
    it.skip('finds a tool at its published location', () => {
        const definition = listCatalogEntries('replicate').find((entry) => entry.type === 'tool');
        if (definition?.type !== 'tool') {
            throw new Error('Expected a catalog tool fixture');
        }
        const expected = { type: 'tool', name: definition.name, sourceLocation: definition.location.ts };

        expect(findCatalogFunctions({ provider: definition.provider, name: definition.name })).toContainEqual(expected);
        expect(findCatalogFunctions({ provider: definition.provider, name: definition.name, type: 'tool' })).toStrictEqual([expected]);
        expect(findCatalogFunctions({ provider: definition.provider, name: definition.name, type: 'action' })).toStrictEqual([]);
    });

    it('finds a sync at its published location', () => {
        setSyncLocation('github', 'issues', ISSUES_LOCATION);
        expect(findCatalogFunctions({ provider: 'github', name: 'issues' })).toStrictEqual([
            { type: 'sync', name: 'issues', sourceLocation: ISSUES_LOCATION.ts }
        ]);
    });

    it('finds a sync without a published location in the provider folder', () => {
        setSyncLocation('github', 'issues', undefined);
        expect(findCatalogFunctions({ provider: 'github', name: 'issues' })).toStrictEqual([
            { type: 'sync', name: 'issues', sourceLocation: 'templates-zero/github/syncs/issues.ts' }
        ]);
    });

    it('finds an action', () => {
        expect(findCatalogFunctions({ provider: 'github', name: 'create-issue' })).toStrictEqual([
            { type: 'action', name: 'create-issue', sourceLocation: 'templates-zero/github/actions/create-issue.ts' }
        ]);
    });

    it('returns every type sharing a name, unless a type is given', () => {
        expect(findCatalogFunctions({ provider: 'google-calendar', name: 'settings' }).map((match) => match.type)).toStrictEqual(['sync', 'action']);
        expect(findCatalogFunctions({ provider: 'google-calendar', name: 'settings', type: 'action' })).toStrictEqual([
            { type: 'action', name: 'settings', sourceLocation: 'templates-zero/google-calendar/actions/settings.ts' }
        ]);
    });

    it('resolves aliased providers to the folder they point to', () => {
        setSyncLocation('airtable-pat', 'bases', undefined);
        expect(findCatalogFunctions({ provider: 'airtable-pat', name: 'bases' })).toStrictEqual([
            { type: 'sync', name: 'bases', sourceLocation: 'templates-zero/airtable/syncs/bases.ts' }
        ]);

        setSyncLocation('airtable-pat', 'bases', BASES_LOCATION);
        expect(findCatalogFunctions({ provider: 'airtable-pat', name: 'bases' })).toStrictEqual([
            { type: 'sync', name: 'bases', sourceLocation: BASES_LOCATION.ts }
        ]);
    });

    it('returns nothing for unknown providers, functions or types', () => {
        expect(findCatalogFunctions({ provider: 'this-provider-does-not-exist', name: 'issues' })).toStrictEqual([]);
        expect(findCatalogFunctions({ provider: 'github', name: 'this-function-does-not-exist' })).toStrictEqual([]);
        expect(findCatalogFunctions({ provider: 'github', name: 'issues', type: 'action' })).toStrictEqual([]);
    });
});
