import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DayPicker } from 'react-day-picker';

import { cn } from '@/utils/utils';

import type { ComponentProps } from 'react';

export type CalendarProps = ComponentProps<typeof DayPicker>;

const navButton =
    'absolute top-0 flex size-7 items-center justify-center rounded-ds-xs text-icon-secondary not-aria-disabled:hover:bg-state-hover not-aria-disabled:hover:text-icon-default aria-disabled:cursor-default aria-disabled:opacity-40';

function Chevron({ orientation }: { orientation?: 'up' | 'down' | 'left' | 'right' }) {
    return orientation === 'left' ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />;
}

export function Calendar({ className, classNames, showOutsideDays = false, ...props }: CalendarProps) {
    return (
        <DayPicker
            showOutsideDays={showOutsideDays}
            className={cn('type-text-regular-sm text-text-default', className)}
            classNames={{
                months: 'relative flex gap-6',
                month: 'flex flex-col gap-2',
                month_caption: 'flex h-7 items-center justify-center',
                caption_label: 'type-text-medium-sm text-text-strong',
                nav: 'absolute inset-x-0 top-0',
                button_previous: cn(navButton, 'left-0'),
                button_next: cn(navButton, 'right-0'),
                month_grid: 'border-collapse',
                weekdays: 'flex',
                weekday: 'flex size-8 items-center justify-center type-text-regular-xs text-text-muted',
                week: 'mt-0.5 flex',
                day: 'group/day relative size-8 p-0 text-center',
                day_button:
                    'flex size-8 items-center justify-center rounded-ds-xs tabular-nums outline-none hover:bg-state-hover focus-visible:shadow-focus-outline-default',
                today: 'type-text-medium-sm text-text-strong',
                selected: 'bg-state-selected-muted text-text-strong',
                range_start: 'rounded-l-ds-xs [&>button]:bg-surface-inverse [&>button]:text-text-inverse [&>button]:hover:bg-surface-inverse-hover',
                range_end: 'rounded-r-ds-xs [&>button]:bg-surface-inverse [&>button]:text-text-inverse [&>button]:hover:bg-surface-inverse-hover',
                range_middle: 'rounded-none',
                outside: 'text-text-muted',
                disabled: 'pointer-events-none text-text-disabled',
                hidden: 'invisible',
                ...classNames
            }}
            components={{ Chevron }}
            {...props}
        />
    );
}
