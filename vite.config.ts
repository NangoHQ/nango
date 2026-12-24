/// <reference types="vitest" />

// Configure Vitest (https://vitest.dev/config/)

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defaultExclude, defineConfig } from 'vitest/config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
    plugins: [
        // `@/` is the importing package's src, as the webapp and connect-ui declare in their own Vite configs.
        {
            name: 'package-src-alias',
            resolveId(source, importer) {
                const pkg = source.startsWith('@/') ? importer?.match(/^(.*\/packages\/[^/]+)\/src\//) : null;
                return pkg ? this.resolve(path.join(pkg[1], 'src', source.slice(2)), importer, { skipSelf: true }) : null;
            }
        }
    ],
    resolve: {
        // Unit tests should exercise workspace source, not potentially stale dist/
        // artifacts restored by CI incremental build caches.
        alias: {
            '@nangohq/nango-yaml': path.resolve(rootDir, 'packages/nango-yaml/lib/index.ts')
        }
    },
    test: {
        include: ['**/*.unit.{test,spec}.?(c|m)[jt]s?(x)'],
        // Vitest 4 dropped dist/** from its defaultExclude, so compiled test files
        // built into packages/*/dist get collected and run as duplicates. Re-add it.
        exclude: [...defaultExclude, '**/dist/**'],
        // tests/catalog: tests read a fixture catalog, not the one integration-templates writes into packages/shared.
        setupFiles: ['./tests/setupFiles.ts', './tests/catalog/store.ts'],
        globalSetup: './tests/catalog/setup.ts',
        env: {
            NANGO_ENCRYPTION_KEY: 'RzV4ZGo5RlFKMm0wYWlXdDhxTFhwb3ZrUG5KNGg3TmU=',
            NANGO_LOGS_ES_URL: 'http://fake.com',
            NANGO_LOGS_ES_USER: '',
            NANGO_LOGS_ES_PWD: '',
            NANGO_LOGS_ENABLED: 'false',
            NANGO_DB_NAME: 'nango_test',
            RUNNER_NODE_ID: '1'
        },
        chaiConfig: {
            truncateThreshold: 10000
        }
    },
    server: {
        headers: {
            'Cross-Origin-Embedder-Policy': 'unsafe-none'
        }
    }
});
