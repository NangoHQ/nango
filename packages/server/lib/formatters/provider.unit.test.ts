import { describe, expect, it } from 'vitest';

import { dashboardProviderTemplatesToApi, providerTemplatesToApi } from './provider.js';

import type { CatalogFunctionDefinition } from '@nangohq/shared';

const tool = {
    name: 'create-record',
    description: 'Create a record',
    trigger: { kind: 'http' },
    json_schema: null,
    tags: { read_only_hint: 'false', instructions: 'Confirm first.' }
} as unknown as CatalogFunctionDefinition;

describe('provider templates formatters', () => {
    it('sends tool meta to the dashboard', () => {
        const [fn] = dashboardProviderTemplatesToApi([tool]);
        expect(fn).toMatchObject({ type: 'tool', meta: { instructions: 'Confirm first.', tags: { read_only_hint: 'false' } } });
    });

    it('leaves tool meta out of the public response', () => {
        const [fn] = providerTemplatesToApi([tool]);
        expect(fn).toMatchObject({ type: 'tool', name: 'create-record' });
        expect(fn).not.toHaveProperty('meta');
    });
});
