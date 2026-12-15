import { ChevronsUpDown } from 'lucide-react';
import { useMemo, useState } from 'react';

import { isEnvironmentRole } from '@nangohq/authz';
import { FilterMenu, toggled } from '@nangohq/design-system';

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
    const [open, setOpen] = useState(false);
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

    const onToggle = (option: string) => {
        if (isGroup(option)) {
            // A group replaces whatever was chosen; unticking it leaves nothing chosen.
            onChange(selected.includes(option) ? [] : option);
            return;
        }
        onChange(
            toggled(selected, option)
                .filter((entry) => !isGroup(entry))
                .map(Number)
        );
    };

    return (
        <FilterMenu
            label="Environments"
            trigger={
                // Styled as the role select beside it, and as wide as its field, so the trigger doesn't resize as the label changes.
                <button
                    type="button"
                    disabled={disabled || !environments}
                    aria-label={`Environments: ${label}`}
                    className="flex h-8 w-full items-center justify-between gap-1.5 rounded-ds-sm border-ds-1 border-border-input bg-surface-overlay px-1.5 text-sm text-text-secondary outline-none transition-[background-color,border-color,color,box-shadow] hover:bg-state-hover enabled:hover:border-border-input-hover focus-visible:border-focus-ring-default focus-visible:shadow-[inset_0_0_0_0.5px_var(--focus-ring-default)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                    <span className="truncate">{environments ? label : 'Loading environments…'}</span>
                    <ChevronsUpDown aria-hidden className="size-3 shrink-0" />
                </button>
            }
            open={open}
            onOpenChange={setOpen}
            align="start"
            options={options}
            searchable
            searchPlaceholder="Search environments"
            loading={!environments}
            selected={selected}
            onToggle={onToggle}
            onClear={() => onChange([])}
        />
    );
};
