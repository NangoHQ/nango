import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { aliases, providers } from './providers.js';

import type { CatalogIndex } from '@nangohq/types';

function sha256(text: string): string {
    return createHash('sha256').update(text).digest('hex');
}

/**
 * Writes the fixture catalog (./providers.ts) the way integration-templates writes catalog.json and catalog/, and
 * returns its directory. The directory is named after the fixture's contents, so test processes share it: the first
 * one writes it, and the others find it there.
 */
export function writeFixtureCatalog(): string {
    const files = new Map<string, string>();
    const index: CatalogIndex = { formatVersion: 1, providers: {} };
    for (const provider of providers) {
        const file = `catalog/${provider.providerConfigKey}.json`;
        const text = JSON.stringify(provider, null, 4);
        files.set(file, text);
        const functions = provider.functions ?? [];
        index.providers[provider.providerConfigKey] = {
            file,
            sha256: sha256(text),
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
    files.set('catalog.json', JSON.stringify(index, null, 4));

    const dir = path.join(os.tmpdir(), `nango-test-catalog-${sha256(JSON.stringify([...files])).slice(0, 16)}`);
    if (fs.existsSync(dir)) {
        return dir;
    }

    // Written aside and renamed into place, so a process never reads a half-written catalog.
    const staging = fs.mkdtempSync(`${dir}-`);
    fs.mkdirSync(path.join(staging, 'catalog'));
    for (const [file, text] of files) {
        fs.writeFileSync(path.join(staging, file), text);
    }
    try {
        fs.renameSync(staging, dir);
    } catch (err) {
        fs.rmSync(staging, { recursive: true, force: true });
        // Another process got there first.
        if (!fs.existsSync(dir)) {
            throw err;
        }
    }
    return dir;
}
