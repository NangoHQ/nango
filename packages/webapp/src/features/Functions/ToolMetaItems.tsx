import { Badge, SplitBadge } from '@nangohq/design-system';

import { FunctionMetadataItem } from './FunctionPanel';
import { toCustomTags, toHintBadges } from './toolTags';

import type { ListedNangoToolFunction } from '@nangohq/types';

type ToolTags = ListedNangoToolFunction['meta']['tags'];

export const ToolHintBadges: React.FC<{ tags: ToolTags }> = ({ tags }) => (
    <>
        {toHintBadges(tags).map((badge) => (
            <Badge key={badge.key} variant={badge.variant}>
                {badge.label}
            </Badge>
        ))}
    </>
);

export const ToolMetaItems: React.FC<{ meta: Pick<ListedNangoToolFunction['meta'], 'tags' | 'instructions'> }> = ({ meta }) => {
    const hasHints = toHintBadges(meta.tags).length > 0;
    const customTags = toCustomTags(meta.tags);
    return (
        <>
            {hasHints && (
                <FunctionMetadataItem label="Tags">
                    <div className="flex flex-wrap gap-1.5">
                        <ToolHintBadges tags={meta.tags} />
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
