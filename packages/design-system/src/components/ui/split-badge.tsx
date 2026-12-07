import * as React from 'react';

import { cn } from '../../lib/cn';

export interface SplitBadgeProps extends React.ComponentProps<'span'> {
    label: React.ReactNode;
}

const SplitBadge = React.forwardRef<HTMLSpanElement, SplitBadgeProps>(({ className, label, children, ...props }, ref) => (
    <span
        ref={ref}
        data-slot="split-badge"
        className={cn(
            'type-code-regular-xs inline-flex max-w-full items-stretch overflow-hidden rounded-ds-xs border-ds-hairline border-border-default',
            className
        )}
        {...props}
    >
        <span className="max-w-1/2 shrink-0 border-r-[0.5px] border-border-default bg-surface-panel-muted px-1 wrap-anywhere text-text-secondary">{label}</span>
        <span className="min-w-0 bg-surface-raised px-1 break-words text-text-default">{children}</span>
    </span>
));
SplitBadge.displayName = 'SplitBadge';

export { SplitBadge };
