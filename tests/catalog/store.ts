import { vi } from 'vitest';

/** What the factory uses of the store module, which the source and the build each declare. */
interface StoreModule {
    CatalogStore: new (options: { dir: string; maxProviders: number; maxBytes: number }) => unknown;
    catalogStore: unknown;
}

/**
 * Points the catalog store at the fixture catalog (./providers.ts), instead of the catalog integration-templates
 * writes into packages/shared. Both copies of the module are mocked: shared's own tests import its source, and every
 * other package imports @nangohq/shared's build.
 */
async function withFixtureCatalog<T extends StoreModule>(importOriginal: () => Promise<T>): Promise<T> {
    const { writeFixtureCatalog } = await import('./write.js');
    const original = await importOriginal();
    return Object.assign({}, original, {
        catalogStore: new original.CatalogStore({ dir: writeFixtureCatalog(), maxProviders: 200, maxBytes: 64 * 1024 * 1024 })
    });
}

vi.mock(import('../../packages/shared/lib/services/catalog/store.js'), withFixtureCatalog);
vi.mock(import('../../packages/shared/dist/services/catalog/store.js'), withFixtureCatalog);
