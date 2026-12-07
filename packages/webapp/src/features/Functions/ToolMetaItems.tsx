import { Badge, SplitBadge } from '@nangohq/design-system';

import { FunctionMetadataItem } from './FunctionPanel';
import { toCustomTags, toHintBadges } from './toolTags';

import type { ListedNangoToolFunction } from '@nangohq/types';

export const ToolMetaItems: React.FC<{ meta: Pick<ListedNangoToolFunction['meta'], 'tags' | 'instructions'> }> = ({ meta }) => {
    const hints = toHintBadges(meta.tags);
    const customTags = toCustomTags(meta.tags);
    return (
        <>
            {hints.length > 0 && (
                <FunctionMetadataItem label="Tags">
                    <div className="flex flex-wrap gap-1.5">
                        {hints.map((badge) => (
                            <Badge key={badge.key} variant={badge.variant}>
                                {badge.label}
                            </Badge>
                        ))}
                    </div>
                </FunctionMetadataItem>
            )}
            {customTags.length > 0 && (
                <FunctionMetadataItem label="Custom tags">
                    <div className="flex flex-wrap items-start gap-1.5">
                        {customTags.map((tag) => (
                            <SplitBadge key={tag.key} label={tag.key}>
                                {tag.value}
                            </SplitBadge>
                        ))}
                    </div>
                </FunctionMetadataItem>
            )}
            {meta.instructions && (
                <FunctionMetadataItem label="Agent instructions">
                    <p className="break-words whitespace-pre-wrap type-text-regular-xs text-text-default">{meta.instructions}</p>
                </FunctionMetadataItem>
            )}
        </>
    );
};
