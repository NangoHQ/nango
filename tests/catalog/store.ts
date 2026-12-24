import { vi } from 'vitest';

import type * as store from '../../packages/shared/lib/services/catalog/store.js';

/**
 * Points the catalog store at the fixture catalog that ./setup.ts writes, instead of the catalog integration-templates
 * writes into packages/shared. Both copies of the module are mocked: shared's own tests import its source, and every
 * other package imports @nangohq/shared's build.
 */
async function withFixtureCatalog(importOriginal: () => Promise<typeof store>): Promise<typeof store> {
    const { inject } = await import('vitest');
    const original = await importOriginal();
    return {
        ...original,
        catalogStore: new original.CatalogStore({ dir: inject('catalogDir'), maxProviders: 200, maxBytes: 64 * 1024 * 1024 })
    };
}

vi.mock(import('../../packages/shared/lib/services/catalog/store.js'), withFixtureCatalog);
vi.mock(import('../../packages/shared/dist/services/catalog/store.js'), withFixtureCatalog);
