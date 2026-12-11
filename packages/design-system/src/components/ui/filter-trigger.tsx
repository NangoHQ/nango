import { ChevronDown } from 'lucide-react';
import { forwardRef } from 'react';

import { cn } from '../../lib/cn';
import { Button } from './button';

import type { ButtonProps } from './button';

export interface FilterTriggerProps extends Omit<ButtonProps, 'children' | 'variant' | 'size' | 'asChild'> {
    label: string;
    selectedLabel?: string | null;
    count: number;
    mono?: boolean;
}

export const FilterTrigger = forwardRef<HTMLButtonElement, FilterTriggerProps>(({ label, selectedLabel, count, mono = false, ...props }, ref) => {
    const active = count > 0;
    const showsValue = count === 1 && Boolean(selectedLabel);
    let accessibleName = label;
    if (showsValue) {
        accessibleName = `${label}: ${selectedLabel}`;
    } else if (count > 1) {
        accessibleName = `${label}, ${count} selected`;
    }
    return (
        // A filter menu gives its trigger role="combobox", which takes no name from its text.
        <Button ref={ref} variant={active ? 'outline-filled-selected' : 'outline-filled'} size="sm" aria-label={accessibleName} {...props}>
            <span className={cn(showsValue && 'text-text-secondary')}>{label}</span>
            {showsValue && (
                <>
                    <span aria-hidden className="h-3 w-px bg-border-default" />
                    <span className={cn('max-w-40 truncate text-text-strong', mono ? 'type-code-regular-xs' : 'type-text-medium-xs')}>{selectedLabel}</span>
                </>
            )}
            {count > 1 && <span className="rounded-ds-sm bg-surface-panel-inset px-1.5 py-0.5 type-code-regular-xs text-text-secondary">{count}</span>}
            <ChevronDown className="size-3 text-icon-secondary" />
        </Button>
    );
});
FilterTrigger.displayName = 'FilterTrigger';
