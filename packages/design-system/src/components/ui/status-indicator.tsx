import { cva } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '../../lib/cn';

import type { VariantProps } from 'class-variance-authority';

export const statusIndicatorVariants = cva('inline-flex w-fit shrink-0 items-center whitespace-nowrap', {
    variants: {
        tone: {
            neutral: '',
            muted: 'text-text-muted',
            success: 'text-text-secondary',
            info: 'text-text-secondary',
            warning: 'font-ds-medium text-text-warning',
            danger: 'font-ds-medium text-text-danger'
        },
        size: {
            sm: 'gap-1.25',
            md: 'gap-1.5'
        }
    },
    defaultVariants: {
        tone: 'neutral',
        size: 'md'
    }
});

// Keep the colour in `--status-dot`. A halo mixed from currentColor can't interpolate, so it blinks instead of pulsing.
const dotVariants = cva('shrink-0 rounded-full bg-(--status-dot)', {
    variants: {
        tone: {
            neutral: '[--status-dot:var(--color-border-strong)]',
            muted: '[--status-dot:var(--color-border-default)]',
            success: '[--status-dot:var(--color-icon-success)]',
            info: '[--status-dot:var(--color-icon-info)]',
            warning: '[--status-dot:var(--color-icon-warning)]',
            danger: '[--status-dot:var(--color-icon-danger)]'
        },
        size: {
            sm: 'size-1.5',
            md: 'size-1.75'
        },
        pulse: {
            true: 'motion-safe:animate-status-halo',
            false: ''
        },
        hollow: {
            true: 'bg-transparent border-[1.5px] border-current',
            false: ''
        }
    },
    defaultVariants: {
        tone: 'neutral',
        size: 'md',
        pulse: false,
        hollow: false
    }
});

export interface StatusIndicatorProps extends React.ComponentProps<'span'>, VariantProps<typeof statusIndicatorVariants> {
    pulse?: boolean;
    hollow?: boolean;
}

const StatusIndicator = React.forwardRef<HTMLSpanElement, StatusIndicatorProps>(
    ({ className, tone, size, pulse = false, hollow = false, children, ...props }, ref) => {
        const dotRef = React.useRef<HTMLSpanElement>(null);

        // A dot's animation starts when it mounts. Starting it at 0 on the document timeline keeps later dots in step.
        React.useLayoutEffect(() => {
            if (!pulse) {
                return;
            }
            for (const animation of dotRef.current?.getAnimations?.() ?? []) {
                animation.startTime = 0;
            }
        }, [pulse]);

        return (
            <span ref={ref} data-slot="status-indicator" className={cn(statusIndicatorVariants({ tone, size }), className)} {...props}>
                <span ref={dotRef} aria-hidden className={dotVariants({ tone, size, pulse, hollow })} />
                {children}
            </span>
        );
    }
);
StatusIndicator.displayName = 'StatusIndicator';

export { StatusIndicator };
