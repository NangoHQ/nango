import { describe, expect, it } from 'vitest';

import { listCatalogEntries } from './actions.js';
import { findCatalogFunctions, getCatalogSyncLocation } from './functions.js';

/** Path of a catalog sync's versioned file: `templates-zero/<provider>/syncs/<name>/<hash>.<ext>`. */
function syncKey(provider: string, name: string, ext: 'cjs' | 'ts'): unknown {
    return expect.stringMatching(new RegExp(`^templates-zero/${provider}/syncs/${name}/[0-9a-f]{64}\\.${ext}$`));
}

describe('getCatalogSyncLocation', () => {
    it("returns a sync's location in the catalog", () => {
        expect(getCatalogSyncLocation('github', 'issues')).toStrictEqual({ js: syncKey('github', 'issues', 'cjs'), ts: syncKey('github', 'issues', 'ts') });
    });

    it("returns an alias's location, which points at its target's files", () => {
        expect(getCatalogSyncLocation('airtable-pat', 'bases')).toStrictEqual({
            js: syncKey('airtable', 'bases', 'cjs'),
            ts: syncKey('airtable', 'bases', 'ts')
        });
    });

    it('returns null for unknown providers or syncs', () => {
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

    it("finds a sync's versioned file", () => {
        expect(findCatalogFunctions({ provider: 'github', name: 'issues' })).toStrictEqual([
            { type: 'sync', name: 'issues', sourceLocation: syncKey('github', 'issues', 'ts') }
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
        expect(findCatalogFunctions({ provider: 'airtable-pat', name: 'bases' })).toStrictEqual([
            { type: 'sync', name: 'bases', sourceLocation: syncKey('airtable', 'bases', 'ts') }
        ]);
    });

    it('returns nothing for unknown providers, functions or types', () => {
        expect(findCatalogFunctions({ provider: 'this-provider-does-not-exist', name: 'issues' })).toStrictEqual([]);
        expect(findCatalogFunctions({ provider: 'github', name: 'this-function-does-not-exist' })).toStrictEqual([]);
        expect(findCatalogFunctions({ provider: 'github', name: 'issues', type: 'action' })).toStrictEqual([]);
    });
});
