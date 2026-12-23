import { afterEach, describe, expect, it, vi } from 'vitest';

import { catalogStore } from '@nangohq/shared';

import flowService from './flow.service.js';

function providerWithSyncsAndActions() {
    const templates = flowService.getProviderTemplates('github');
    if (!templates) {
        throw new Error('expected the GitHub templates in the catalog');
    }
    return templates;
}

describe('Flow service tests', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should get a provider templates as standard config', () => {
        const templates = providerWithSyncsAndActions();

        expect(templates.providerConfigKey).toBe('github');
        expect(templates.syncs.map(({ name }) => name)).toStrictEqual(['issues']);
        expect(templates.actions.map(({ name }) => name)).toStrictEqual(['create-issue', 'list-issues']);
        expect(templates['on-events']).toStrictEqual([]);
        for (const flow of [...templates.syncs, ...templates.actions]) {
            expect(flow.source).toBe('catalog');
            expect(flow.sdk_version).toMatch(/-zero$/);
        }
    });

    it('should return null for a provider without templates', () => {
        expect(flowService.getProviderTemplates('this-provider-does-not-exist')).toBeNull();
    });

    it('should return equal standard config for repeated calls', () => {
        const templates = providerWithSyncsAndActions();

        expect(flowService.getProviderTemplates(templates.providerConfigKey)).toStrictEqual(templates);
    });

    it('should convert a provider once until the store reads it again', () => {
        const { providerConfigKey } = providerWithSyncsAndActions();
        const entry = catalogStore.getEntry(providerConfigKey);
        if (!entry) {
            throw new Error('expected a catalog entry');
        }
        const getEntry = vi.spyOn(catalogStore, 'getEntry').mockReturnValue(entry);

        const first = flowService.getProviderTemplates(providerConfigKey);
        const second = flowService.getProviderTemplates(providerConfigKey);
        expect(second?.syncs[0]).toBe(first?.syncs[0]);
        expect(second?.syncs).not.toBe(first?.syncs);

        getEntry.mockReturnValue({ ...entry });
        expect(flowService.getProviderTemplates(providerConfigKey)?.syncs[0]).not.toBe(first?.syncs[0]);
    });

    it('should get flow by integration and name', () => {
        const templates = providerWithSyncsAndActions();
        const provider = templates.providerConfigKey;
        const [sync] = templates.syncs;
        const [action] = templates.actions;
        if (!sync || !action) {
            throw new Error('expected a sync and an action');
        }

        expect(flowService.getFlowByIntegrationAndName({ provider, type: 'sync', scriptName: sync.name })).toStrictEqual(sync);
        expect(flowService.getFlowByIntegrationAndName({ provider, type: 'action', scriptName: action.name })).toStrictEqual(action);
        expect(flowService.getFlowByIntegrationAndName({ provider, type: 'sync', scriptName: 'does-not-exist' })).toBeNull();
        expect(flowService.getFlowByIntegrationAndName({ provider: 'this-provider-does-not-exist', type: 'sync', scriptName: sync.name })).toBeNull();
    });

    it('should resolve the symlink target name for symlinked providers and return null otherwise', () => {
        expect(flowService.getSymLinkTargetName('github-app')).toBe('github');
        // The target folder is canonical, so it must not itself be a symlink.
        expect(flowService.getSymLinkTargetName('github')).toBeNull();
        expect(flowService.getSymLinkTargetName('this-provider-does-not-exist')).toBeNull();
        // A symlinked provider gets its target's templates under its own key.
        const symlinked = flowService.getProviderTemplates('github-app');
        expect(symlinked?.providerConfigKey).toBe('github-app');
        expect(symlinked?.syncs.map(({ name }) => name)).toStrictEqual(['issues']);
    });
});
