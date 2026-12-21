import { Copy, Pencil, Trash2, Zap } from 'lucide-react';
import { useState } from 'react';

import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuShortcut,
    DropdownMenuTrigger
} from '@/components/ui/DropdownMenu';
import { Button } from '../src/components/ui/button';
import { SplitButton, SplitButtonAction, SplitButtonMenuTrigger } from '../src/components/ui/split-button';

import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta<typeof DropdownMenu> = {
    component: DropdownMenu,
    title: 'App Components/UI/DropdownMenu',
    parameters: { layout: 'centered' },
    decorators: [
        (Story) => (
            <div className="h-72">
                <Story />
            </div>
        )
    ]
};
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
    render: () => (
        <DropdownMenu defaultOpen>
            <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="md">
                    Actions
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
                <DropdownMenuItem>View details</DropdownMenuItem>
                <DropdownMenuItem>Edit configuration</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
};

export const FromSplitButton: Story = {
    render: () => (
        <SplitButton variant="primary">
            <SplitButtonAction>
                <Zap /> Add integration
            </SplitButtonAction>
            <DropdownMenu defaultOpen>
                <DropdownMenuTrigger asChild>
                    <SplitButtonMenuTrigger label="More setup options" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem>Add with custom OAuth app</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </SplitButton>
    )
};

export const LabelsIconsAndShortcuts: Story = {
    render: () => (
        <DropdownMenu defaultOpen>
            <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="md">
                    Connection
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuGroup>
                    <DropdownMenuLabel>Connection</DropdownMenuLabel>
                    <DropdownMenuItem>
                        <Pencil /> Rename
                        <DropdownMenuShortcut>⌘R</DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem>
                        <Copy /> Copy ID
                        <DropdownMenuShortcut>⌘C</DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled>
                        <Zap /> Trigger sync
                    </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive">
                    <Trash2 /> Delete
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
};

const CheckboxMenu = () => {
    const [showArchived, setShowArchived] = useState(true);
    const [showErrors, setShowErrors] = useState(false);

    return (
        <DropdownMenu defaultOpen>
            <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="md">
                    View
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuLabel>Show</DropdownMenuLabel>
                <DropdownMenuCheckboxItem checked={showArchived} onCheckedChange={setShowArchived}>
                    Archived
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked={showErrors} onCheckedChange={setShowErrors}>
                    Errors only
                </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
};

export const CheckboxItems: Story = {
    render: () => <CheckboxMenu />
};
