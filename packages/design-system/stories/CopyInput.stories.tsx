import { CopyInput } from '@/components/patterns/CopyInput';

import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta<typeof CopyInput> = {
    component: CopyInput,
    title: 'App Components/Patterns/CopyInput',
    parameters: { layout: 'padded' }
};
export default meta;
type Story = StoryObj<typeof meta>;

const ROWS = [
    { label: 'Default', node: <CopyInput value="https://api.nango.dev/oauth/callback" copyLabel="Copy callback URL" /> },
    { label: 'Mono', node: <CopyInput value="a1b2c3d4-5e6f-7a8b-9c0d-e1f2a3b4c5d6" mono copyLabel="Copy environment ID" /> },
    { label: 'Disabled', node: <CopyInput value="https://api.nango.dev/oauth/callback" disabled /> }
];

export const States: Story = {
    render: () => (
        <div className="grid grid-cols-[max-content_360px] items-center gap-x-8 gap-y-4">
            {ROWS.map((row) => (
                <div key={row.label} className="contents">
                    <span className="story-section-heading">{row.label}</span>
                    <div>{row.node}</div>
                </div>
            ))}
        </div>
    )
};
