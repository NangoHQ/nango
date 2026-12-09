import { describe, expect, it, vi } from 'vitest';

import { toFunctionDetails } from './functionDetails.utils';

import type { ListedNangoActionFunction, ListedNangoToolFunction, NangoFunctionTemplate } from '@nangohq/types';
import type { JSONSchema7 } from 'json-schema';

vi.mock('@/features/Playground/input.utils', () => import('../../../../features/Playground/input.utils'));
vi.mock('@/utils/scripts', () => import('../../../../utils/scripts'));

const context = { env: 'dev', integration: 'github', provider: 'github' };
const action: ListedNangoActionFunction = {
    name: 'create-issue',
    type: 'action',
    description: 'Create an issue',
    scopes: ['issues:write'],
    id: 1,
    enabled: true,
    source: 'standalone',
    last_deployed: null,
    input: 'Input',
    returns: ['Output'],
    json_schema: {
        definitions: {
            Input: { type: 'object', properties: { title: { type: 'string' } } },
            Output: { type: 'object', properties: { id: { type: 'integer' } } }
        }
    }
};
const tool: ListedNangoToolFunction = {
    name: action.name,
    type: 'tool',
    description: action.description ?? '',
    uuid: 'tool-uuid',
    integration_id: 'github',
    provider: 'github',
    id: null,
    enabled: true,
    source: 'repo',
    last_deployed: null,
    input_json_schema: { $ref: '#/definitions/Input', definitions: action.json_schema?.definitions },
    output_json_schema: { $ref: '#/definitions/Output', definitions: action.json_schema?.definitions },
    meta: { tags: {}, required_scopes: { all: ['issues:write'] } }
};

describe('toFunctionDetails', () => {
    it.each<JSONSchema7>([{ type: 'null' }, { type: 'object' }])('omits null and empty-object input and output schemas: %j', (schema) => {
        const native = toFunctionDetails({ ...tool, input_json_schema: schema, output_json_schema: schema }, context);
        const legacy = toFunctionDetails({ ...action, json_schema: { definitions: { Input: schema, Output: schema } } }, context);

        for (const details of [native, legacy]) {
            expect(details.inputSchema).toBeNull();
            expect(details.outputSchemas).toEqual([]);
        }
    });

    it('normalizes action and tool schemas into the same display fields', () => {
        const legacy = toFunctionDetails(action, context);
        const native = toFunctionDetails(tool, context);
        expect(native.name).toBe(legacy.name);
        expect(native.description).toBe(legacy.description);
        expect(native.scopes).toEqual(legacy.scopes);
        expect(legacy.scopesMatch).toBeNull();
        for (const details of [legacy, native]) {
            expect(details.inputSchema).toMatchObject({
                type: 'object',
                properties: { title: { type: 'string' } }
            });
            expect(details.outputSchemas).toHaveLength(1);
            expect(details.outputSchemas[0]?.schema).toMatchObject({
                type: 'object',
                properties: { id: { type: 'integer' } }
            });
        }
    });

    it('supports pulling native tools while keeping execution, source loading, and deletion type-specific', () => {
        expect(toFunctionDetails(tool, context)).toMatchObject({
            runType: 'tool',
            code: { kind: 'deployed', type: 'tool' },
            pullCommand: 'nango pull github create-issue --env dev',
            delete: undefined
        });
        expect(toFunctionDetails(action, context)).toMatchObject({
            runType: 'action',
            code: { kind: 'deployed', type: 'action' },
            delete: { type: 'action' },
            pullCommand: 'nango pull github create-issue --env dev -a'
        });
        expect(toFunctionDetails(action, context).delete?.description).toContain('delete the tool "create-issue"');
        expect(toFunctionDetails({ ...tool, enabled: false }, context).runType).toBeNull();
        expect(toFunctionDetails({ ...action, enabled: false }, context).runType).toBeNull();
    });

    it('tells a tool apart from an action listed under tools, and carries only the tool its meta', () => {
        const meta = { tags: { read_only_hint: 'true' }, instructions: 'Confirm the repository first.' };
        expect(toFunctionDetails({ ...tool, meta }, context)).toMatchObject({ implementation: 'tool', toolMeta: meta });
        expect(toFunctionDetails(action, context)).toMatchObject({ implementation: 'action', toolMeta: null });
    });

    it('pulls a native tool by public name from the selected integration and environment', () => {
        expect(toFunctionDetails({ ...tool, name: 'get_issue' }, { ...context, integration: 'my-github', env: 'prod' }).pullCommand).toBe(
            'nango pull my-github get_issue --env prod'
        );
    });

    it.each([
        { requiredScopes: { all: ['repo', 'read:org'] as [string, string] }, scopes: ['repo', 'read:org'], scopesMatch: 'all' },
        { requiredScopes: { any: ['repo', 'public_repo'] as [string, string] }, scopes: ['repo', 'public_repo'], scopesMatch: 'any' },
        { requiredScopes: { none: true as const }, scopes: [], scopesMatch: null },
        { requiredScopes: undefined, scopes: [], scopesMatch: null }
    ])('displays tool scope requirement $requiredScopes', ({ requiredScopes, scopes, scopesMatch }) => {
        const details = toFunctionDetails({ ...tool, meta: { tags: {}, ...(requiredScopes && { required_scopes: requiredScopes }) } }, context);
        expect(details).toMatchObject({ scopes, scopesMatch });
    });

    it('keeps templates on catalog source loading with no execution or deletion', () => {
        const template: NangoFunctionTemplate = { name: 'template', type: 'action', input: 'Input', returns: [], json_schema: action.json_schema };
        expect(toFunctionDetails(template, context)).toMatchObject({
            source: 'template',
            code: { kind: 'template', type: 'action' },
            runType: null,
            delete: undefined,
            pullCommand: 'nango pull github template --catalog -a'
        });
    });

    it('targets the integration when pulling a template for an integration not named after its provider', () => {
        const template: NangoFunctionTemplate = { name: 'template', type: 'action', input: 'Input', returns: [], json_schema: action.json_schema };
        expect(toFunctionDetails(template, { ...context, integration: 'my-github' }).pullCommand).toBe(
            'nango pull github template --catalog --target my-github -a'
        );
    });
});
