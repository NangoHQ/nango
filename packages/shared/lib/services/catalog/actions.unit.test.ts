import { describe, expect, it } from 'vitest';

import { getCatalogEntry, getCatalogFunctionByUuid, getCatalogTool, isTemplatesZeroPath, listCatalogEntries, listCatalogTools } from './actions.js';
import { catalogStore } from './store.js';
import { generateCatalogFunctionUuid } from './uuid.js';

describe('catalog tools reader', () => {
    it('returns anthropic create-message from the catalog', () => {
        const tool = getCatalogTool('anthropic', 'create-message');
        expect(tool).toBeDefined();
        expect(tool?.name).toBe('create-message');
        expect(tool?.type).toBe('action');
        expect(tool?.output.length).toBeGreaterThan(0);
        expect(tool?.sdkVersion.endsWith('-zero')).toBe(true);
        expect(tool?.fileLocation).toBe('templates-zero/anthropic/build/anthropic_actions_create-message.cjs');
        expect(tool?.sourceLocation).toBe('templates-zero/anthropic/actions/create-message.ts');
        expect(tool?.capabilities.usesRecords).toBe(false);
        expect(tool?.capabilities.usesOutbound).toBe(false);
        expect(tool?.capabilities.usesMetadata).toBe(false);
        expect(tool?.capabilities.usesInvoke).toBe(false);
        expect(typeof tool?.capabilities.usesCheckpoints).toBe('boolean');
        expect(tool).not.toHaveProperty('endpoint');
    });

    it('lists catalog tools for a provider and omits unknown providers', () => {
        const anthropic = listCatalogTools('anthropic');
        expect(anthropic.some((tool) => tool.name === 'create-message')).toBe(true);
        expect(listCatalogTools('this-provider-does-not-exist')).toEqual([]);
    });

    it('keeps every published provider compatible with the mixed reader', () => {
        for (const provider of catalogStore.listProviders()) {
            const integration = catalogStore.getEntry(provider)!;
            const entries = listCatalogEntries(integration.providerConfigKey);
            const actions = listCatalogTools(integration.providerConfigKey);
            expect(actions).toEqual(entries.filter((entry) => entry.type === 'action'));
            expect(actions).toHaveLength(integration.actions.length);
            for (const action of actions) {
                expect(getCatalogEntry(integration.providerConfigKey, action.name)).toStrictEqual(action);
                expect(getCatalogTool(integration.providerConfigKey, action.name)).toStrictEqual(action);
            }
            const functions = entries.filter((entry) => entry.type !== 'action');
            expect(functions).toHaveLength(integration.functions?.length ?? 0);
            for (const definition of functions) {
                expect(getCatalogFunctionByUuid(definition.uuid)).toStrictEqual(definition);
            }
        }
    }, 30_000);

    it('does not treat a reserved UUID as catalog membership or turn a legacy action into a native function', () => {
        const uuid = generateCatalogFunctionUuid({ provider: 'anthropic', name: 'create-message' });

        expect(getCatalogFunctionByUuid(uuid)).toBeUndefined();
        expect(getCatalogFunctionByUuid('not-a-uuid')).toBeUndefined();
    });

    it('recognizes templates-zero paths', () => {
        expect(isTemplatesZeroPath('templates-zero/github/build/github_actions_create-issue.cjs')).toBe(true);
        expect(isTemplatesZeroPath('account/1/environment/1/config/2/create-issue-v1.js')).toBe(false);
    });

    it('resolves aliased providers to the canonical templates-zero folder', () => {
        const tool = getCatalogTool('microsoft-word', 'create-word-document');
        expect(tool?.fileLocation).toBe('templates-zero/microsoft-word-oauth2-cc/build/microsoft-word-oauth2-cc_actions_create-word-document.cjs');
        expect(tool?.sourceLocation).toBe('templates-zero/microsoft-word-oauth2-cc/actions/create-word-document.ts');
    });
});
