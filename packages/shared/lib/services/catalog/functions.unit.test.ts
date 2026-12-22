import { afterEach, describe, expect, it, vi } from 'vitest';

import { listCatalogEntries } from './actions.js';
import { findCatalogFunctions, getCatalogSyncLocation } from './functions.js';
import { catalogStore } from './store.js';

/** Path of a catalog sync's versioned file: `templates-zero/<provider>/syncs/<name>/<hash>.<ext>`. */
function syncKey(provider: string, name: string, ext: 'cjs' | 'ts'): unknown {
    return expect.stringMatching(new RegExp(`^templates-zero/${provider}/syncs/${name}/[0-9a-f]{64}\\.${ext}$`));
}

describe('getCatalogSyncLocation', () => {
    it("returns a sync's location in the catalog", () => {
        expect(getCatalogSyncLocation('github', 'sync-issues')).toStrictEqual({
            js: syncKey('github', 'sync-issues', 'cjs'),
            ts: syncKey('github', 'sync-issues', 'ts')
        });
    });

    it("returns an alias's location, which points at its target's files", () => {
        expect(getCatalogSyncLocation('airtable-pat', 'sync-bases')).toStrictEqual({
            js: syncKey('airtable', 'sync-bases', 'cjs'),
            ts: syncKey('airtable', 'sync-bases', 'ts')
        });
    });

    it('returns null for unknown providers or syncs', () => {
        expect(getCatalogSyncLocation('github', 'this-sync-does-not-exist')).toBeNull();
        expect(getCatalogSyncLocation('this-provider-does-not-exist', 'issues')).toBeNull();
    });
});

describe('findCatalogFunctions', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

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

    it("finds a sync's versioned file", () => {
        expect(findCatalogFunctions({ provider: 'github', name: 'sync-issues' })).toStrictEqual([
            { type: 'sync', name: 'sync-issues', sourceLocation: syncKey('github', 'sync-issues', 'ts') }
        ]);
    });

    it('finds an action', () => {
        expect(findCatalogFunctions({ provider: 'anthropic', name: 'create-message' })).toStrictEqual([
            { type: 'action', name: 'create-message', sourceLocation: 'templates-zero/anthropic/actions/create-message.ts' }
        ]);
    });

    it('returns every type sharing a name, unless a type is given', () => {
        // No published provider has a sync and an action sharing a name, so add an action named after a sync.
        const anthropic = catalogStore.getEntry('anthropic');
        const action = anthropic?.actions[0];
        if (!anthropic || !action) {
            throw new Error('Expected anthropic catalog actions');
        }
        const withSharedName = { ...anthropic, actions: [...anthropic.actions, { ...action, name: 'models' }] };
        const getEntry = catalogStore.getEntry.bind(catalogStore);
        vi.spyOn(catalogStore, 'getEntry').mockImplementation((provider) => (provider === 'anthropic' ? withSharedName : getEntry(provider)));

        expect(findCatalogFunctions({ provider: 'anthropic', name: 'models' }).map((match) => match.type)).toStrictEqual(['sync', 'action']);
        expect(findCatalogFunctions({ provider: 'anthropic', name: 'models', type: 'action' })).toStrictEqual([
            { type: 'action', name: 'models', sourceLocation: 'templates-zero/anthropic/actions/models.ts' }
        ]);
    });

    it('resolves aliased providers to the folder they point to', () => {
        expect(findCatalogFunctions({ provider: 'airtable-pat', name: 'sync-bases' })).toStrictEqual([
            { type: 'sync', name: 'sync-bases', sourceLocation: syncKey('airtable', 'sync-bases', 'ts') }
        ]);
    });

    it('returns nothing for unknown providers, functions or types', () => {
        expect(findCatalogFunctions({ provider: 'this-provider-does-not-exist', name: 'issues' })).toStrictEqual([]);
        expect(findCatalogFunctions({ provider: 'github', name: 'this-function-does-not-exist' })).toStrictEqual([]);
        expect(findCatalogFunctions({ provider: 'github', name: 'sync-issues', type: 'action' })).toStrictEqual([]);
    });
});
