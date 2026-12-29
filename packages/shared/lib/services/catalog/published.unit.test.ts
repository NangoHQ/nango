import { describe, expect, it, vi } from 'vitest';

import { report } from '@nangohq/utils';

import { isTool } from '../functions/models/functions.js';
import { CatalogReader } from './reader.js';
import { CatalogStore, PUBLISHED_CATALOG_DIR } from './store.js';

vi.mock('@nangohq/utils', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), report: vi.fn() }));

/**
 * The catalog integration-templates writes into packages/shared. Every other test reads a fixture catalog instead
 * (tests/catalog), so these are the checks that what integration-templates publishes is something Nango can serve.
 */
describe('the published catalog', () => {
    const store = new CatalogStore({ dir: PUBLISHED_CATALOG_DIR, maxProviders: 50, maxBytes: 50 * 1024 * 1024 });
    const reader = new CatalogReader(store);

    it('reads every provider file, matching the counts in catalog.json', () => {
        const providers = store.listProviders();
        expect(providers.length).toBeGreaterThan(0);

        for (const provider of providers) {
            const integration = store.getEntry(provider);
            const functions = integration?.functions ?? [];
            expect({ provider, counts: store.getCounts(provider) }).toStrictEqual({
                provider,
                counts: {
                    actions: integration?.actions.length,
                    syncs: integration?.syncs.length,
                    functions: functions.length,
                    tools: functions.filter(isTool).length
                }
            });
        }
        expect(report).not.toHaveBeenCalled();
    }, 30_000);

    it('keeps every provider compatible with the mixed reader', () => {
        for (const provider of store.listProviders()) {
            const integration = store.getEntry(provider);
            if (!integration) {
                throw new Error(`'${provider}' has no catalog entry`);
            }
            const entries = reader.listEntries(provider);
            const actions = reader.listActions(provider);
            expect(actions).toEqual(entries.filter((entry) => entry.type === 'action'));
            expect(actions).toHaveLength(integration.actions.length);
            for (const action of actions) {
                expect(reader.getEntry(provider, action.name)).toStrictEqual(action);
                expect(reader.getAction(provider, action.name)).toStrictEqual(action);
            }
            const functions = entries.filter((entry) => entry.type !== 'action');
            expect(functions).toHaveLength(integration.functions?.length ?? 0);
            for (const definition of functions) {
                expect(reader.getFunctionByUuid(definition.uuid)).toStrictEqual(definition);
            }
        }
    }, 30_000);
});
