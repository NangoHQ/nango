import { ArrowUpRight, CircleAlert, List, RotateCcw, SearchX } from 'lucide-react';

import { Button, CopyButton, LinkButton } from '@nangohq/design-system';

import { EmptyState } from '@/components/ui/EmptyState';

import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta<typeof EmptyState> = {
    component: EmptyState,
    title: 'App Components/UI/EmptyState',
    parameters: { layout: 'padded' }
};
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
    args: {
        icon: <List />,
        title: 'No operations',
        description: 'Operations show up here when a connection syncs, runs an action, receives a webhook or uses the proxy. Logs are kept for 15 days.',
        actions: (
            <Button asChild variant="outline" size="sm">
                <a href="https://nango.dev/docs" target="_blank" rel="noreferrer">
                    Read the docs
                    <ArrowUpRight />
                </a>
            </Button>
        )
    }
};

export const NoResults: Story = {
    args: {
        icon: <SearchX />,
        title: 'No operations found',
        description: 'Try changing your filters or the time range.',
        actions: (
            <LinkButton tone="accent" size="sm">
                Clear filters
            </LinkButton>
        )
    }
};

export const WithDetail: Story = {
    args: {
        icon: <CircleAlert />,
        title: "Couldn't load this operation",
        description: "Its details, payload and logs didn't load. Try again in a moment.",
        detail: (
            <div className="flex items-center gap-1 type-code-regular-xs text-text-secondary">
                1794867523997_4Dm9FXRb
                <CopyButton value="1794867523997_4Dm9FXRb" size="xs" label="Copy operation ID" tooltip="Copy" />
            </div>
        ),
        actions: (
            <Button variant="outline" size="sm">
                <RotateCcw />
                Try again
            </Button>
        )
    }
};
