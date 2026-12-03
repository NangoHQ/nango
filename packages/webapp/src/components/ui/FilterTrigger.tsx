import { ChevronDown } from 'lucide-react';
import { forwardRef } from 'react';

import { Button } from '@nangohq/design-system';

import { cn } from '@/utils/utils';
import { CountBadge } from './CountBadge';

import type { ButtonProps } from '@nangohq/design-system';

export interface FilterTriggerProps extends Omit<ButtonProps, 'children' | 'variant' | 'size' | 'asChild'> {
    label: string;
    selectedLabel?: string | null;
    count: number;
}

export const FilterTrigger = forwardRef<HTMLButtonElement, FilterTriggerProps>(({ label, selectedLabel, count, ...props }, ref) => {
    const active = count > 0;
    return (
        <Button ref={ref} variant={active ? 'outline-filled-selected' : 'outline-filled'} size="sm" {...props}>
            <span className={cn(active && 'text-text-secondary')}>{label}</span>
            {count === 1 && selectedLabel && (
                <>
                    <span aria-hidden className="h-3 w-px bg-border-default" />
                    <span className="max-w-40 truncate type-text-medium-xs text-text-strong">{selectedLabel}</span>
                </>
            )}
            {count > 1 && <CountBadge count={count} />}
            <ChevronDown className="size-3 text-icon-secondary" />
        </Button>
    );
});
FilterTrigger.displayName = 'FilterTrigger';
