import { describe, expect, it } from 'vitest';

import { findCatalogFunctions, getCatalogSyncLocation } from './functions.js';

/** Path of a catalog file the fixture catalog versions: `templates-zero/<provider>/<folder>/<name>/<hash>.<ext>`. */
function versionedKey(provider: string, folder: string, name: string, hash: string, ext: 'cjs' | 'ts'): string {
    return `templates-zero/${provider}/${folder}/${name}/${hash.repeat(64)}.${ext}`;
}

describe('getCatalogSyncLocation', () => {
    it("returns a sync's location in the catalog", () => {
        expect(getCatalogSyncLocation('github', 'issues')).toStrictEqual({
            js: versionedKey('github', 'syncs', 'issues', '1', 'cjs'),
            ts: versionedKey('github', 'syncs', 'issues', '1', 'ts')
        });
    });

    it("returns an alias's location, which points at its target's files", () => {
        expect(getCatalogSyncLocation('github-app', 'issues')).toStrictEqual(getCatalogSyncLocation('github', 'issues'));
    });

    it('returns null for unknown providers or syncs', () => {
        expect(getCatalogSyncLocation('github', 'this-sync-does-not-exist')).toBeNull();
        expect(getCatalogSyncLocation('github', 'create-issue')).toBeNull();
        expect(getCatalogSyncLocation('this-provider-does-not-exist', 'issues')).toBeNull();
    });
});

describe('findCatalogFunctions', () => {
    it('finds a tool at its published location', () => {
        const expected = { type: 'tool', name: 'get-model', sourceLocation: versionedKey('replicate', 'tools', 'get-model', '2', 'ts') };

        expect(findCatalogFunctions({ provider: 'replicate', name: 'get-model' })).toStrictEqual([expected]);
        expect(findCatalogFunctions({ provider: 'replicate', name: 'get-model', type: 'tool' })).toStrictEqual([expected]);
        expect(findCatalogFunctions({ provider: 'replicate', name: 'get-model', type: 'action' })).toStrictEqual([]);
    });

    it("finds a sync's versioned file", () => {
        expect(findCatalogFunctions({ provider: 'github', name: 'issues' })).toStrictEqual([
            { type: 'sync', name: 'issues', sourceLocation: versionedKey('github', 'syncs', 'issues', '1', 'ts') }
        ]);
    });

    it('finds an action', () => {
        expect(findCatalogFunctions({ provider: 'github', name: 'create-issue' })).toStrictEqual([
            { type: 'action', name: 'create-issue', sourceLocation: 'templates-zero/github/actions/create-issue.ts' }
        ]);
    });

    it('returns every type sharing a name, unless a type is given', () => {
        expect(findCatalogFunctions({ provider: 'google-calendar', name: 'settings' })).toStrictEqual([
            { type: 'sync', name: 'settings', sourceLocation: versionedKey('google-calendar', 'syncs', 'settings', '4', 'ts') },
            { type: 'action', name: 'settings', sourceLocation: 'templates-zero/google-calendar/actions/settings.ts' }
        ]);
        expect(findCatalogFunctions({ provider: 'google-calendar', name: 'settings', type: 'action' })).toStrictEqual([
            { type: 'action', name: 'settings', sourceLocation: 'templates-zero/google-calendar/actions/settings.ts' }
        ]);
    });

    it('resolves aliased providers to the folder they point to', () => {
        expect(findCatalogFunctions({ provider: 'github-app', name: 'issues' })).toStrictEqual([
            { type: 'sync', name: 'issues', sourceLocation: versionedKey('github', 'syncs', 'issues', '1', 'ts') }
        ]);
        expect(findCatalogFunctions({ provider: 'github-app', name: 'create-issue' })).toStrictEqual([
            { type: 'action', name: 'create-issue', sourceLocation: 'templates-zero/github/actions/create-issue.ts' }
        ]);
    });

    it('returns nothing for unknown providers, functions or types', () => {
        expect(findCatalogFunctions({ provider: 'this-provider-does-not-exist', name: 'issues' })).toStrictEqual([]);
        expect(findCatalogFunctions({ provider: 'github', name: 'this-function-does-not-exist' })).toStrictEqual([]);
        expect(findCatalogFunctions({ provider: 'github', name: 'issues', type: 'action' })).toStrictEqual([]);
    });
});
