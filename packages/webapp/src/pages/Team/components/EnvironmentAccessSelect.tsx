import { useMemo } from 'react';

import { MultiSelect } from '@/components/ui/MultiSelect';
import { useMeta } from '@/hooks/useMeta';

import type { Role } from '@nangohq/types';

/**
 * Picks the environments a non-admin role applies in. Nothing selected means every environment the role reaches.
 * Administrators can't be limited, so the picker only renders for other roles.
 */
export const EnvironmentAccessSelect: React.FC<{
    role: Role;
    value: number[];
    onChange: (value: number[]) => void;
}> = ({ role, value, onChange }) => {
    const { data: meta } = useMeta();
    const environments = meta?.data.environments;

    const options = useMemo(() => (environments ?? []).map((env) => ({ value: String(env.id), label: env.name })), [environments]);

    // Only ids of existing environments are shown. Ids of deleted ones stay in `value` until the next change: they
    // never match, and dropping them could empty the list, which would remove the limit.
    const selected = useMemo(() => value.map(String).filter((id) => options.some((option) => option.value === id)), [value, options]);

    const label = useMemo(() => {
        // Until the environments load, nothing can be matched, so don't claim "No environments".
        if (!environments && value.length > 0) {
            return 'Environments';
        }
        if (selected.length === 0) {
            return value.length > 0 ? 'No environments' : 'All environments';
        }
        if (selected.length === 1) {
            return options.find((option) => option.value === selected[0])?.label ?? '1 environment';
        }
        return 'Environments';
    }, [environments, selected, options, value.length]);

    if (role === 'administrator') {
        return null;
    }

    return (
        <MultiSelect
            label={label}
            options={options}
            selected={selected}
            loading={!environments}
            searchPlaceholder="Search environments"
            emptyText="No environments found."
            onValueChange={(next) => onChange(next.map(Number))}
        />
    );
};
