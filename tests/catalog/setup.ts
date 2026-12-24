import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { aliases, providers } from './providers.js';

import type { CatalogIndex } from '@nangohq/types';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
    export interface ProvidedContext {
        /** The fixture catalog's directory, for ./store.ts. */
        catalogDir: string;
    }
}

let dir: string | undefined;

/**
 * Vitest global setup: writes the fixture catalog (./providers.ts) to a temporary directory, the way
 * integration-templates writes catalog.json and catalog/. ./store.ts points the catalog store at it.
 */
export function setup(project: TestProject): void {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nango-catalog-'));
    fs.mkdirSync(path.join(dir, 'catalog'));

    const index: CatalogIndex = { formatVersion: 1, providers: {} };
    for (const provider of providers) {
        const file = `catalog/${provider.providerConfigKey}.json`;
        const text = JSON.stringify(provider, null, 4);
        fs.writeFileSync(path.join(dir, file), text);
        const functions = provider.functions ?? [];
        index.providers[provider.providerConfigKey] = {
            file,
            sha256: createHash('sha256').update(text).digest('hex'),
            counts: {
                actions: provider.actions.length,
                syncs: provider.syncs.length,
                functions: functions.length,
                tools: functions.filter(({ trigger }) => trigger.kind === 'http' && !trigger.subscriptions?.length).length
            }
        };
    }
    for (const [alias, target] of Object.entries(aliases)) {
        index.providers[alias] = { aliasOf: target };
    }
    fs.writeFileSync(path.join(dir, 'catalog.json'), JSON.stringify(index, null, 4));

    project.provide('catalogDir', dir);
}

export function teardown(): void {
    if (dir) {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
