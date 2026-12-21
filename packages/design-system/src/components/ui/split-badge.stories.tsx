import { SplitBadge } from './split-badge';

import type { Meta, StoryObj } from '@storybook/react';

const meta: Meta<typeof SplitBadge> = {
    title: 'Design System/Components/SplitBadge',
    component: SplitBadge,
    parameters: { layout: 'padded' }
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
    render: () => (
        <div className="flex flex-wrap items-center gap-1.5">
            <SplitBadge label="team">workplace</SplitBadge>
            <SplitBadge label="labels">calendar, scheduling</SplitBadge>
        </div>
    )
};

export const LongValue: Story = {
    render: () => (
        <div className="flex w-64 flex-wrap items-start gap-1.5">
            <SplitBadge label="notes">a long free-text value that wraps onto a second line inside the badge</SplitBadge>
        </div>
    )
};
