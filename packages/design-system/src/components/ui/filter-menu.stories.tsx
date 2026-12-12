import { useState } from 'react';

import { FilterMenu, toggled } from './filter-menu';
import { FilterTrigger } from './filter-trigger';

import type { FilterCheckState, FilterMenuOption, FilterMenuProps } from './filter-menu';
import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta = {
    title: 'Design System/Components/FilterMenu',
    component: FilterMenu,
    parameters: { layout: 'padded' }
};
export default meta;
type Story = StoryObj<typeof meta>;

const STATUSES: FilterMenuOption[] = ['Success', 'Failed', 'Running', 'Cancelled', 'Timeout', 'Waiting'].map((label) => ({
    value: label.toLowerCase(),
    label
}));

const CONNECTIONS: FilterMenuOption[] = [
    'a42cf515-6bd4-4c1f-9389-b4ccd1ab9ce4',
    'b9e58975-4dc5-4243-8feb-07ce377532da',
    'c14fad81-ccd2-4479-be64-3174e3fc3a15',
    '78f14123-3d01-49a5-8e5e-825dea272e53'
].map((value) => ({ value, label: value, mono: true }));

const TYPES: FilterMenuOption[] = [
    { value: 'sync', label: 'Sync', children: ['run', 'init', 'pause', 'cancel'].map((label) => ({ value: `sync:${label}`, label })) },
    { value: 'tool', label: 'Tool' },
    { value: 'webhook', label: 'Webhook', children: ['incoming', 'forward'].map((label) => ({ value: `webhook:${label}`, label })) },
    { value: 'proxy', label: 'Proxy' }
];

const RANGES: FilterMenuOption[] = ['Last 15 minutes', 'Last hour', 'Last 24 hours', 'Last 3 days', 'Last 7 days', 'Last 14 days'].map((label) => ({
    value: label,
    label
}));

type MultiArgs = Partial<Omit<Extract<FilterMenuProps, { mode?: 'multiple' }>, 'mode'>>;

function Multi({ label, options, initial = [], ...rest }: MultiArgs & { label: string; options: FilterMenuOption[]; initial?: string[] }) {
    const [open, setOpen] = useState(true);
    const [selected, setSelected] = useState(initial);
    return (
        <FilterMenu
            label={label}
            trigger={<FilterTrigger label={label} count={selected.length} selectedLabel={options.find((o) => o.value === selected[0])?.label} />}
            open={open}
            onOpenChange={setOpen}
            options={options}
            selected={selected}
            onToggle={(value) => setSelected((current) => toggled(current, value))}
            onClear={() => setSelected([])}
            {...rest}
        />
    );
}

export const SingleSelect: Story = {
    render: () => <Single />
};

export const MultiSelect: Story = {
    render: () => <Multi label="Status" options={STATUSES} initial={['failed', 'timeout']} />
};

export const Searchable: Story = {
    render: () => <Multi label="Connection" options={CONNECTIONS} initial={[CONNECTIONS[0]?.value ?? '']} searchable />
};

function Groups() {
    const [open, setOpen] = useState(true);
    const [selected, setSelected] = useState<string[]>(['sync:run']);
    const checkState = (value: string): FilterCheckState => {
        if (selected.includes(value)) return 'checked';
        const group = TYPES.find((option) => option.value === value);
        if (group?.children?.some((child) => selected.includes(child.value))) return 'indeterminate';
        const parent = TYPES.find((option) => option.children?.some((child) => child.value === value));
        return parent && selected.includes(parent.value) ? 'checked' : 'unchecked';
    };
    return (
        <FilterMenu
            label="Type"
            trigger={<FilterTrigger label="Type" count={selected.length} selectedLabel={selected[0]} />}
            open={open}
            onOpenChange={setOpen}
            options={TYPES}
            selected={selected}
            checkState={checkState}
            onToggle={(value) => setSelected((current) => toggled(current, value))}
            onClear={() => setSelected([])}
        />
    );
}

export const ExpandableGroups: Story = {
    render: () => <Groups />
};

export const LimitAndNote: Story = {
    render: () => <Multi label="Status" options={STATUSES} initial={['success', 'failed']} max={2} note="Showing the first 6. Search to find others." />
};

function Single({ withAction = false, clearable }: { withAction?: boolean; clearable?: boolean }) {
    const [openFacet, setOpenFacet] = useState<'menu' | 'custom' | null>('menu');
    const [value, setValue] = useState<string | null>('Last 24 hours');
    return (
        <div className="flex flex-col items-start gap-2">
            <FilterMenu
                mode="single"
                label="Time range"
                trigger={<FilterTrigger label="Time range" count={value ? 1 : 0} selectedLabel={value} />}
                open={openFacet === 'menu'}
                onOpenChange={(open) => setOpenFacet(open ? 'menu' : null)}
                options={RANGES}
                value={value}
                onValueChange={setValue}
                clearable={clearable}
                actions={withAction ? [{ label: 'Custom range…', onSelect: () => setOpenFacet('custom') }] : undefined}
            />
            {openFacet === 'custom' && (
                <div role="status" className="text-ds-sm text-text-secondary">
                    Custom range picker open
                </div>
            )}
        </div>
    );
}

export const SingleSelectWithAction: Story = {
    render: () => <Single withAction />
};

export const SingleSelectNotClearable: Story = {
    render: () => <Single clearable={false} />
};

const MANY: FilterMenuOption[] = Array.from({ length: 200 }, (_, i) => ({ value: `customer-${i + 1}`, label: `customer-${i + 1}`, mono: true }));
const PAGE = 25;

function Paged() {
    const [open, setOpen] = useState(true);
    const [value, setValue] = useState<string | null>(null);
    const [count, setCount] = useState(PAGE);
    const [loadingMore, setLoadingMore] = useState(false);
    return (
        <FilterMenu
            mode="single"
            label="Customer"
            trigger={<FilterTrigger label="Customer" count={value ? 1 : 0} selectedLabel={value} mono />}
            open={open}
            onOpenChange={setOpen}
            options={MANY.slice(0, count)}
            value={value}
            onValueChange={setValue}
            searchable
            hasMore={count < MANY.length}
            loadingMore={loadingMore}
            onLoadMore={() => {
                setLoadingMore(true);
                setTimeout(() => {
                    setCount((c) => c + PAGE);
                    setLoadingMore(false);
                }, 600);
            }}
        />
    );
}

export const LoadMoreOnScroll: Story = {
    render: () => <Paged />
};

export const Loading: Story = {
    render: () => <Multi label="Integration" options={[]} searchable loading />
};

export const NoValues: Story = {
    render: () => <Multi label="Integration" options={[]} searchable />
};

export const Error: Story = {
    render: () => <Multi label="Integration" options={[]} searchable error onRetry={() => undefined} />
};
