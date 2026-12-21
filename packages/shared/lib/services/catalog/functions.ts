import { getCatalogEntry, TEMPLATES_ZERO_PREFIX } from './actions.js';
import { catalogStore } from './store.js';

import type { CatalogFileLocation, FunctionListType, ScriptTypeLiteral } from '@nangohq/types';

export interface CatalogFunction {
    type: FunctionListType;
    name: string;
    /** TypeScript source storage key. */
    sourceLocation: string;
}

const scriptTypeToFolder: Record<ScriptTypeLiteral, 'syncs' | 'actions' | 'on-events'> = {
    sync: 'syncs',
    action: 'actions',
    'on-event': 'on-events'
};

/** A catalog sync's versioned files (its `location`), or null when the sync isn't in the catalog. */
export function getCatalogSyncLocation(provider: string, name: string): CatalogFileLocation | null {
    return catalogStore.getEntry(provider)?.syncs.find((sync) => sync.name === name)?.location ?? null;
}

/**
 * Catalog functions of a provider matching a name, one per type.
 * Syncs and Functions use their versioned files (`location`); other entries use the unversioned files in the
 * canonical provider folder.
 */
export function findCatalogFunctions({ provider, name, type }: { provider: string; name: string; type?: FunctionListType | undefined }): CatalogFunction[] {
    const integration = catalogStore.getEntry(provider);
    if (!integration) {
        return [];
    }

    const folder = integration.symLinkTargetName ?? provider;
    const onEventNames = Object.values(integration.onEventScripts).flat();

    const matches: CatalogFunction[] = [];
    const addMatch = (matchType: ScriptTypeLiteral, sourceLocation = `${TEMPLATES_ZERO_PREFIX}/${folder}/${scriptTypeToFolder[matchType]}/${name}.ts`) => {
        matches.push({ type: matchType, name, sourceLocation });
    };

    const sync = integration.syncs.find((sync) => sync.name === name);
    if (sync) {
        addMatch('sync', sync.location.ts);
    }
    if (integration.actions.some((action) => action.name === name)) {
        addMatch('action');
    }
    if (onEventNames.includes(name)) {
        addMatch('on-event');
    }

    const entry = getCatalogEntry(provider, name);
    if (entry?.type === 'tool') {
        matches.push({ type: 'tool', name, sourceLocation: entry.location.ts });
    }

    return type ? matches.filter((match) => match.type === type) : matches;
}
