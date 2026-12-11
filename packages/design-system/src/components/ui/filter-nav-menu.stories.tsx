import { useState } from 'react';

import { FilterMenu, toggled } from './filter-menu';
import { FilterNavMenu } from './filter-nav-menu';
import { FilterTrigger } from './filter-trigger';
import { LinkButton } from './link-button';

import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta<typeof FilterNavMenu> = {
    title: 'Design System/Components/FilterNavMenu',
    component: FilterNavMenu,
    parameters: { layout: 'padded' }
};
export default meta;
type Story = StoryObj<typeof meta>;

const VALUES: Record<string, string[]> = {
    connection: ['a42cf515-6bd4-4c1f-9389-b4ccd1ab9ce4', 'b9e58975-4dc5-4243-8feb-07ce377532da', 'c14fad81-ccd2-4479-be64-3174e3fc3a15'],
    function: ['fetch-contacts', 'create-ticket', 'sync-users'],
    environment: ['dev', 'prod']
};
const LABELS: Record<string, string> = { connection: 'Connection', function: 'Function', environment: 'Environment' };

function MultiPanes() {
    const [open, setOpen] = useState(false);
    const [selected, setSelected] = useState<Record<string, string[]>>({ function: ['sync-users'] });
    const setKeys = Object.keys(selected).filter((key) => (selected[key]?.length ?? 0) > 0);
    const onlyKey = setKeys.length === 1 ? setKeys[0] : undefined;
    return (
        <FilterNavMenu
            trigger={<FilterTrigger label="More filters" count={setKeys.length} selectedLabel={onlyKey ? LABELS[onlyKey] : null} />}
            open={open}
            onOpenChange={setOpen}
            items={Object.keys(VALUES).map((key) => ({ value: key, label: LABELS[key] ?? key, selectedCount: selected[key]?.length ?? 0 }))}
            renderPane={(key, paneProps) => {
                const current = selected[key] ?? [];
                return (
                    <FilterMenu
                        {...paneProps}
                        label={LABELS[key] ?? key}
                        options={(VALUES[key] ?? []).map((value) => ({ value, label: value, mono: key === 'connection' }))}
                        selected={current}
                        onToggle={(value) => setSelected((s) => ({ ...s, [key]: toggled(current, value) }))}
                        onClear={() => setSelected((s) => ({ ...s, [key]: [] }))}
                        searchable
                    />
                );
            }}
        />
    );
}

export const MultiSelectPanes: Story = {
    render: () => <MultiPanes />
};

function SinglePanes() {
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState<{ key: string; value: string } | null>({ key: 'connection', value: VALUES.connection?.[0] ?? '' });
    return (
        <div className="flex items-center gap-2">
            {filter && (
                <div className="px-1">
                    <LinkButton tone="accent" size="sm" onClick={() => setFilter(null)}>
                        Clear
                    </LinkButton>
                </div>
            )}
            <FilterNavMenu
                trigger={
                    <FilterTrigger
                        label={filter ? (LABELS[filter.key] ?? filter.key) : 'Filter'}
                        count={filter ? 1 : 0}
                        selectedLabel={filter?.value}
                        mono={filter?.key === 'connection'}
                    />
                }
                open={open}
                onOpenChange={setOpen}
                items={Object.keys(VALUES).map((key) => ({ value: key, label: LABELS[key] ?? key, selectedCount: filter?.key === key ? 1 : 0 }))}
                renderPane={(key, paneProps) => (
                    <FilterMenu
                        {...paneProps}
                        mode="single"
                        label={LABELS[key] ?? key}
                        options={(VALUES[key] ?? []).map((value) => ({ value, label: value, mono: key === 'connection' }))}
                        value={filter?.key === key ? filter.value : null}
                        onValueChange={(value) => {
                            setFilter(value === null ? null : { key, value });
                            setOpen(false);
                        }}
                        searchable={key !== 'environment'}
                    />
                )}
            />
        </div>
    );
}

export const SingleSelectPanes: Story = {
    name: 'Single Select Panes (Billing filter)',
    render: () => <SinglePanes />
};
