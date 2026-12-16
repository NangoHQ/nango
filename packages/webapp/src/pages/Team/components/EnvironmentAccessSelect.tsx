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

/** Environments for an environment role: a group or specific ones. Renders nothing for other roles. */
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
        if (value.length === 1 && environments) {
            return environments.find((env) => env.id === value[0])?.name ?? '1 environment';
        }
        return `${value.length} environments`;
    }, [environments, value]);

    if (!isEnvironmentRole(role)) {
        return null;
    }

    const onSelectedChange = (next: string[]) => {
        // A group replaces the selection; a specific environment drops the group.
        const addedGroup = next.find((option) => isGroup(option) && !selected.includes(option));
        if (addedGroup && isGroup(addedGroup)) {
            onChange(addedGroup);
            return;
        }
        onChange(next.filter((option) => !isGroup(option)).map(Number));
    };

    return (
        // Radix popover: Base UI popups can't be clicked inside Radix dialogs.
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
