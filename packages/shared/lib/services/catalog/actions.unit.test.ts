import { describe, expect, it } from 'vitest';

import { getCatalogEntry, getCatalogFunctionByUuid, getCatalogTool, isTemplatesZeroPath, listCatalogEntries, listCatalogTools } from './actions.js';
import { generateCatalogFunctionUuid } from './uuid.js';

describe('catalog tools reader', () => {
    it('returns a legacy action from the catalog', () => {
        const tool = getCatalogTool('github', 'create-issue');

        expect(Object.keys(tool?.jsonSchema?.definitions ?? {})).toStrictEqual(['ActionInput_github_createissue', 'ActionOutput_github_createissue']);
        expect(tool).toStrictEqual({
            name: 'create-issue',
            description: 'Create an issue in a repository.',
            input: 'ActionInput_github_createissue',
            output: ['ActionOutput_github_createissue'],
            scopes: ['repo'],
            jsonSchema: tool?.jsonSchema,
            version: '1.0.0',
            sdkVersion: '0.72.6-zero',
            fileLocation: 'templates-zero/github/build/github_actions_create-issue.cjs',
            sourceLocation: 'templates-zero/github/actions/create-issue.ts',
            capabilities: { usesRecords: false, usesOutbound: false, usesCheckpoints: false, usesMetadata: false, usesInvoke: false },
            type: 'action'
        });
    });

    it('lists only legacy actions as catalog tools, and nothing for unknown providers', () => {
        expect(listCatalogTools('replicate').map(({ name }) => name)).toStrictEqual(['list-models']);
        expect(listCatalogEntries('replicate').map(({ name, type }) => ({ name, type }))).toStrictEqual([
            { name: 'list-models', type: 'action' },
            { name: 'get-model', type: 'tool' },
            { name: 'prediction-completed', type: 'function' }
        ]);
        expect(listCatalogTools('this-provider-does-not-exist')).toEqual([]);
    });

    it('returns native functions by name, but not as legacy actions', () => {
        expect(getCatalogEntry('replicate', 'get-model')).toMatchObject({ name: 'get-model', type: 'tool', source: 'catalog', provider: 'replicate' });
        expect(getCatalogTool('replicate', 'get-model')).toBeUndefined();
    });

    it('finds a native function by its UUID', () => {
        const uuid = generateCatalogFunctionUuid({ provider: 'replicate', name: 'get-model' });

        expect(getCatalogFunctionByUuid(uuid)).toStrictEqual(getCatalogEntry('replicate', 'get-model'));
        expect(getCatalogFunctionByUuid(uuid.toUpperCase())?.uuid).toBe(uuid);
    });

    it('does not treat a reserved UUID as catalog membership or turn a legacy action into a native function', () => {
        const uuid = generateCatalogFunctionUuid({ provider: 'github', name: 'create-issue' });

        expect(getCatalogFunctionByUuid(uuid)).toBeUndefined();
        expect(getCatalogFunctionByUuid('not-a-uuid')).toBeUndefined();
    });

    it('recognizes templates-zero paths', () => {
        expect(isTemplatesZeroPath('templates-zero/github/build/github_actions_create-issue.cjs')).toBe(true);
        expect(isTemplatesZeroPath('account/1/environment/1/config/2/create-issue-v1.js')).toBe(false);
    });

    it('resolves aliased providers to the canonical templates-zero folder', () => {
        const tool = getCatalogTool('github-app', 'create-issue');
        expect(tool?.fileLocation).toBe('templates-zero/github/build/github_actions_create-issue.cjs');
        expect(tool?.sourceLocation).toBe('templates-zero/github/actions/create-issue.ts');
    });
});
