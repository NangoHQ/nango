import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

import type { CatalogIndex, FlowZeroJson } from '@nangohq/types';

const dir = fileURLToPath(new URL('fixture', import.meta.url));

// The catalog store rejects a provider file whose sha256 doesn't match catalog.json. After editing fixture/catalog/,
// refresh catalog.json with `npm run test:unit -- tests/catalog -u`. Aliases are only in catalog.json, so edit them there.
it('fixture/catalog.json lists every provider file with its sha256 and counts', async () => {
    const current = JSON.parse(fs.readFileSync(path.join(dir, 'catalog.json'), 'utf8')) as CatalogIndex;
    const providers: CatalogIndex['providers'] = {};
    for (const [provider, summary] of Object.entries(current.providers)) {
        if ('aliasOf' in summary) {
            providers[provider] = summary;
        }
    }
    for (const name of fs.readdirSync(path.join(dir, 'catalog'))) {
        const file = `catalog/${name}`;
        const text = fs.readFileSync(path.join(dir, file), 'utf8');
        const { actions, syncs, functions = [] } = JSON.parse(text) as FlowZeroJson;
        providers[path.basename(name, '.json')] = {
            file,
            sha256: createHash('sha256').update(text).digest('hex'),
            counts: {
                actions: actions.length,
                syncs: syncs.length,
                functions: functions.length,
                tools: functions.filter(({ trigger }) => trigger.kind === 'http' && !trigger.subscriptions?.length).length
            }
        };
    }

    // Sorted like the published catalog.json
    const index: CatalogIndex = { formatVersion: 1, providers: Object.fromEntries(Object.entries(providers).sort(([a], [b]) => a.localeCompare(b))) };
    await expect(`${JSON.stringify(index, null, 4)}\n`).toMatchFileSnapshot('fixture/catalog.json');
});
