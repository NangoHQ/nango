import { useMemo } from 'react';

import { isEnvironmentRole } from '@nangohq/authz';

import { ComboboxSelect } from '@/components/ui/Combobox';
import { useMeta } from '@/hooks/useMeta';

import type { EnvironmentGroup, EnvironmentScope, Role } from '@nangohq/types';

export const ENVIRONMENT_GROUP_LABELS: Record<EnvironmentGroup, string> = {
    all: 'All environments',
    production: 'All production environments',
    'non-production': 'All non-production environments'
};

const GROUPS = Object.keys(ENVIRONMENT_GROUP_LABELS) as EnvironmentGroup[];

function isGroup(value: string): value is EnvironmentGroup {
    return (GROUPS as string[]).includes(value);
}

/**
 * Picks the environments an environment role covers: a group, which includes environments created later, or specific ones.
 * Choosing a group clears specific environments, and the other way round. Other roles have no environments,
 * so the picker only renders for environment roles.
 */
export const EnvironmentAccessSelect: React.FC<{
    role: Role;
    value: EnvironmentScope;
    onChange: (value: EnvironmentScope) => void;
    disabled?: boolean;
}> = ({ role, value, onChange, disabled = false }) => {
    const { data: meta } = useMeta();
    const environments = meta?.data.environments;

    const options = useMemo(
        () => [
            ...GROUPS.map((group) => ({ value: group as string, label: ENVIRONMENT_GROUP_LABELS[group] })),
            ...(environments ?? []).map((env) => ({ value: String(env.id), label: env.name }))
        ],
        [environments]
    );

    const selected = useMemo(() => (Array.isArray(value) ? value.map(String) : [value]), [value]);

    const label = useMemo(() => {
        if (!Array.isArray(value)) {
            return ENVIRONMENT_GROUP_LABELS[value];
        }
        if (value.length === 0) {
            return 'Select environments';
        }
        // Until the environments load, nothing can be named.
        if (value.length === 1 && environments) {
            return environments.find((env) => env.id === value[0])?.name ?? '1 environment';
        }
        return `${value.length} environments`;
    }, [environments, value]);

    if (!isEnvironmentRole(role)) {
        return null;
    }

    const onSelectedChange = (next: string[]) => {
        // Choosing a group replaces whatever was chosen, and choosing a specific environment drops the group.
        const addedGroup = next.find((option) => isGroup(option) && !selected.includes(option));
        if (addedGroup && isGroup(addedGroup)) {
            onChange(addedGroup);
            return;
        }
        onChange(next.filter((option) => !isGroup(option)).map(Number));
    };

    return (
        // A Radix popover, unlike a Base UI one, can be used inside the Radix dialogs this sits in.
        <ComboboxSelect
            allowMultiple
            modal
            label="Environments"
            fieldLabel={environments ? label : 'Loading environments…'}
            options={options}
            selected={selected}
            onSelectedChange={onSelectedChange}
            onClearAll={() => onChange([])}
            reorderOnSelect={false}
            loading={!environments}
            disabled={disabled || !environments}
            searchPlaceholder="Search environments"
            emptyText="No environments found."
        />
    );
};
