import { fileURLToPath } from 'node:url';

import { vi } from 'vitest';

/** What the factory uses of the store module, which the source and the build each declare. */
interface StoreModule {
    CatalogStore: new (options: { dir: string; maxProviders: number; maxBytes: number }) => unknown;
    catalogStore: unknown;
}

/**
 * Points the catalog store at the fixture catalog (./fixture), instead of the catalog integration-templates writes into
 * packages/shared. Both copies of the module are mocked: shared's own tests import its source, and every other package
 * imports @nangohq/shared's build.
 */
async function withFixtureCatalog<T extends StoreModule>(importOriginal: () => Promise<T>): Promise<T> {
    const original = await importOriginal();
    return Object.assign({}, original, {
        catalogStore: new original.CatalogStore({ dir: fileURLToPath(new URL('fixture', import.meta.url)), maxProviders: 200, maxBytes: 64 * 1024 * 1024 })
    });
}

/**
 * Vitest registers mocks per test file. Call this from a setup file, which runs again before every test file: a module
 * imported once and cached, like this one, would only register the mock for the first file in a shared module registry.
 */
export function mockCatalogStore(): void {
    vi.doMock(import('../../packages/shared/lib/services/catalog/store.js'), withFixtureCatalog);
    vi.doMock(import('../../packages/shared/dist/services/catalog/store.js'), withFixtureCatalog);
}
