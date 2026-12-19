import { Badge } from '@nangohq/design-system';

import { FunctionMetadataItem } from './FunctionPanel';

import type { RequiredScopes } from '@nangohq/types';

export interface ScopeRequirement {
    scopes: string[];
    match: 'all' | 'any' | null;
}

export function toScopeRequirement({
    requiredScopes,
    legacyScopes
}: {
    requiredScopes?: RequiredScopes | undefined;
    legacyScopes?: string[] | undefined;
}): ScopeRequirement {
    if (requiredScopes?.any) {
        return { scopes: requiredScopes.any, match: 'any' };
    }
    if (requiredScopes?.all) {
        return { scopes: requiredScopes.all, match: 'all' };
    }
    // A legacy scopes list doesn't say whether every scope is needed or just one.
    return { scopes: legacyScopes ?? [], match: null };
}

const MATCH_LABEL = { all: 'Requires all of:', any: 'Requires one of:' };

export const FunctionScopesItem: React.FC<ScopeRequirement> = ({ scopes, match }) => {
    if (scopes.length === 0) {
        return null;
    }
    return (
        <FunctionMetadataItem label="Scopes">
            <div className="flex flex-col items-start gap-1.5">
                {match && scopes.length > 1 && <span className="type-text-regular-xs text-text-secondary">{MATCH_LABEL[match]}</span>}
                {scopes.map((scope) => (
                    <Badge key={scope} variant="secondary">
                        {scope}
                    </Badge>
                ))}
            </div>
        </FunctionMetadataItem>
    );
};
