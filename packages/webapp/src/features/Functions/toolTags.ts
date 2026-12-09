import type { FunctionTagValue } from '@nangohq/types';

export interface ToolHintBadge {
    key: string;
    label: string;
    variant: 'success' | 'warning' | 'danger' | 'secondary';
}

export interface ToolCustomTag {
    key: string;
    value: string;
}

const HINT_BADGES: Record<string, { true: Omit<ToolHintBadge, 'key'> | null; false: Omit<ToolHintBadge, 'key'> | null }> = {
    read_only_hint: { true: { label: 'read-only', variant: 'success' }, false: { label: 'write', variant: 'warning' } },
    destructive_hint: { true: { label: 'destructive', variant: 'danger' }, false: null },
    idempotent_hint: { true: { label: 'idempotent', variant: 'secondary' }, false: null }
};

const HINT_KEYS = new Set(Object.keys(HINT_BADGES));

function isHint(key: string, value: FunctionTagValue): value is 'true' | 'false' {
    return HINT_KEYS.has(key) && (value === 'true' || value === 'false');
}

export function toHintBadges(tags: Record<string, FunctionTagValue>): ToolHintBadge[] {
    return Object.keys(HINT_BADGES).flatMap((key) => {
        const value = tags[key];
        if (value === undefined || !isHint(key, value)) {
            return [];
        }
        const badge = HINT_BADGES[key]?.[value];
        return badge ? [{ key, ...badge }] : [];
    });
}

export function toCustomTags(tags: Record<string, FunctionTagValue>): ToolCustomTag[] {
    return Object.entries(tags)
        .filter(([key, value]) => !isHint(key, value))
        .map(([key, value]) => ({ key, value: Array.isArray(value) ? value.join(', ') : value }))
        .filter((tag) => tag.value !== '');
}

export function hasToolMeta(meta: { tags: Record<string, FunctionTagValue>; instructions?: string | undefined }): boolean {
    return Boolean(meta.instructions) || toHintBadges(meta.tags).length > 0 || toCustomTags(meta.tags).length > 0;
}
