import { toScopeRequirement } from '@/features/Functions/FunctionScopesItem';
import { toFunctionSchemas } from '@/features/Functions/schemas';
import { buildPullCommand, isRunnableFunction, isSyncOrAction } from '@/utils/scripts';

import type { ScopeRequirement } from '@/features/Functions/FunctionScopesItem';
import type { FunctionSchemas } from '@/features/Functions/schemas';
import type { FunctionListSource, FunctionListType, FunctionType, ListedNangoFunction, ListedNangoToolFunction, NangoFunctionTemplate } from '@nangohq/types';

export type DetailsFunction = ListedNangoFunction | NangoFunctionTemplate;

export interface FunctionDetails extends FunctionSchemas {
    name: string;
    description?: string;
    source: FunctionListSource | 'template';
    scopes: string[];
    scopesMatch: ScopeRequirement['match'];
    frequency: string | null;
    pullCommand: string;
    runType: 'sync' | 'action' | 'tool' | null;
    implementation: 'tool' | 'action' | null;
    toolMeta: ListedNangoToolFunction['meta'] | null;
    delete: { type: 'sync' | 'action'; description: string } | undefined;
    code: { kind: 'deployed'; type: FunctionListType } | { kind: 'template'; type: FunctionType };
}

export function toFunctionDetails(
    fn: DetailsFunction,
    { env, integration, provider }: { env: string; integration: string; provider: string }
): FunctionDetails {
    const listed = 'enabled' in fn;
    const deleteType = listed && fn.source !== 'repo' && fn.id != null && isSyncOrAction(fn) ? fn.type : undefined;
    const base = {
        name: fn.name,
        description: fn.description,
        source: listed ? fn.source : ('template' as const),
        frequency: fn.type === 'sync' ? fn.runs : null,
        runType: listed && fn.enabled && isRunnableFunction(fn) ? fn.type : null,
        delete: deleteType && {
            type: deleteType,
            description:
                deleteType === 'sync'
                    ? `You are about to permanently delete the sync "${fn.name}" and all of its synced records. This operation is not reversible, are you sure you wish to continue?`
                    : `You are about to permanently delete the tool "${fn.name}". This operation is not reversible, are you sure you wish to continue?`
        },
        ...toFunctionSchemas(fn)
    };
    if (fn.type === 'tool') {
        const { scopes, match } = toScopeRequirement({ requiredScopes: fn.meta.required_scopes });
        return {
            ...base,
            implementation: 'tool',
            toolMeta: fn.meta,
            scopes,
            scopesMatch: match,
            pullCommand: buildPullCommand({ integration, name: fn.name, type: 'tool', source: { env } }),
            code: { kind: 'deployed', type: 'tool' }
        };
    }
    return {
        ...base,
        implementation: fn.type === 'action' ? 'action' : null,
        toolMeta: null,
        scopes: fn.scopes ?? [],
        scopesMatch: null,
        pullCommand: buildPullCommand({ integration, name: fn.name, type: fn.type, source: listed ? { env } : { catalog: true, provider } }),
        code: listed ? { kind: 'deployed', type: fn.type } : { kind: 'template', type: fn.type }
    };
}
