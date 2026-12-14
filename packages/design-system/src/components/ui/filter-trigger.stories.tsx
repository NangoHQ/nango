import { FilterTrigger } from './filter-trigger';

import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta<typeof FilterTrigger> = {
    title: 'Design System/Components/FilterTrigger',
    component: FilterTrigger,
    parameters: { layout: 'padded' }
};
export default meta;
type Story = StoryObj<typeof meta>;

export const Selections: Story = {
    render: () => (
        <div className="flex flex-wrap items-center gap-2">
            <FilterTrigger label="Integration" count={0} />
            <FilterTrigger label="Integration" count={1} selectedLabel="slack" />
            <FilterTrigger label="Integration" count={2} selectedLabel="slack" />
            <FilterTrigger label="Connection" count={1} selectedLabel="4504f681…3cae" mono />
            <FilterTrigger label="Integration" count={0} disabled />
        </div>
    )
};
