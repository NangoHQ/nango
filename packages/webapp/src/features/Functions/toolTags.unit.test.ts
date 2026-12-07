import { describe, expect, it } from 'vitest';

import { hasToolMeta, toCustomTags, toHintBadges } from './toolTags';

describe('toHintBadges', () => {
    it('labels hints in a fixed order', () => {
        expect(toHintBadges({ idempotent_hint: 'true', destructive_hint: 'true', read_only_hint: 'false' })).toStrictEqual([
            { key: 'read_only_hint', label: 'write', variant: 'warning' },
            { key: 'destructive_hint', label: 'destructive', variant: 'danger' },
            { key: 'idempotent_hint', label: 'idempotent', variant: 'secondary' }
        ]);
    });

    it('drops destructive and idempotent hints that are false', () => {
        expect(toHintBadges({ read_only_hint: 'true', destructive_hint: 'false', idempotent_hint: 'false' })).toStrictEqual([
            { key: 'read_only_hint', label: 'read-only', variant: 'success' }
        ]);
    });

    it('ignores custom tags and hints with a non-boolean value', () => {
        expect(toHintBadges({ read_only_hint: 'maybe', category: 'crm' })).toStrictEqual([]);
    });
});

describe('toCustomTags', () => {
    it('keeps every non-hint tag in order and joins arrays', () => {
        expect(toCustomTags({ labels: ['docs', 'search'], read_only_hint: 'true', category: 'crm' })).toStrictEqual([
            { key: 'labels', value: 'docs, search' },
            { key: 'category', value: 'crm' }
        ]);
    });

    it('drops tags with an empty value', () => {
        expect(toCustomTags({ beta: '', labels: [], category: 'crm' })).toStrictEqual([{ key: 'category', value: 'crm' }]);
    });

    it('keeps a hint key with a non-boolean value as a custom tag', () => {
        expect(toCustomTags({ read_only_hint: 'maybe' })).toStrictEqual([{ key: 'read_only_hint', value: 'maybe' }]);
    });
});

describe('hasToolMeta', () => {
    it('is false when a false destructive hint is the only tag', () => {
        expect(hasToolMeta({ tags: { destructive_hint: 'false' } })).toBe(false);
    });

    it('is true for instructions alone', () => {
        expect(hasToolMeta({ tags: {}, instructions: 'Confirm first.' })).toBe(true);
    });

    it('is true for a custom tag alone', () => {
        expect(hasToolMeta({ tags: { category: 'crm' } })).toBe(true);
    });
});
