import { addDays, addMonths, endOfDay, format, startOfDay, startOfMonth } from 'date-fns';
import { Calendar as CalendarIcon, Check, Clock, Info } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { Badge, Button, InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, Tooltip, TooltipContent, TooltipTrigger } from '@nangohq/design-system';

import { Calendar } from '@/components/ui/Calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { days, fullTimestamp, resolveTimeRange, retentionStart, shortDurationLabel, timeRangeLabel, utcOffsetLabel } from '@/utils/timeRange';
import { cn } from '@/utils/utils';

import type { TimeRange, TimeRangePreset } from '@/utils/timeRange';
import type { DateRange } from 'react-day-picker';

export interface TimeRangePickerProps {
    value: TimeRange;
    onChange: (range: TimeRange) => void;
    presets: TimeRangePreset[];
    retentionDays: number;
    noun: string;
    align?: 'start' | 'end';
}

interface Draft {
    days: DateRange | undefined;
    fromTime: string;
    toTime: string;
}

// The time input can't hold 24:00, so 23:59 on the To field stands for the end of that day.
const END_OF_DAY = '23:59';

function draftFrom(range: TimeRange, earliest: Date): Draft {
    const { from, to } = resolveTimeRange(range);
    if (to <= earliest) {
        return { days: undefined, fromTime: '00:00', toTime: END_OF_DAY };
    }
    if (to > from && to.getTime() === startOfDay(to).getTime()) {
        const lastDay = new Date(to.getTime() - 1);
        return { days: { from, to: lastDay }, fromTime: format(from, 'HH:mm'), toTime: END_OF_DAY };
    }
    return { days: { from, to }, fromTime: format(from, 'HH:mm'), toTime: format(to, 'HH:mm') };
}

function endWithTime(day: Date, time: string): Date {
    return time === END_OF_DAY ? startOfDay(addDays(day, 1)) : withTime(day, time);
}

function withTime(day: Date, time: string): Date {
    const [h, m] = time.split(':').map(Number);
    const date = new Date(day);
    date.setHours(h ?? 0, m ?? 0, 0, 0);
    return date;
}

function isSameDraft(a: Draft, b: Draft): boolean {
    return (
        a.fromTime === b.fromTime &&
        a.toTime === b.toTime &&
        a.days?.from?.getTime() === b.days?.from?.getTime() &&
        a.days?.to?.getTime() === b.days?.to?.getTime()
    );
}

interface DraftError {
    message: string;
    field: 'from' | 'to' | null;
}

function applyDraft(draft: Draft, earliest: Date, now: Date, expiredError: string): Extract<TimeRange, { kind: 'fixed' }> | { error: DraftError } {
    const fromDay = draft.days?.from;
    const toDay = draft.days?.to ?? fromDay;
    if (!fromDay || !toDay || !draft.fromTime || !draft.toTime) {
        return { error: { message: 'Pick a start and end', field: null } };
    }
    const from = withTime(fromDay, draft.fromTime);
    const to = endWithTime(toDay, draft.toTime);
    if (to <= earliest) {
        return { error: { message: expiredError, field: 'to' } };
    }
    if (from >= now) {
        return { error: { message: 'The start must be in the past', field: 'from' } };
    }
    const range = { kind: 'fixed' as const, from: from < earliest ? earliest : from, to: to > now ? now : to };
    if (range.from >= range.to) {
        return { error: { message: 'The end must be after the start', field: 'to' } };
    }
    return range;
}

export const TimeRangePicker: React.FC<TimeRangePickerProps> = ({ value, onChange, presets, retentionDays, noun, align = 'end' }) => {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<Draft>(() => draftFrom(value, retentionStart(retentionDays)));
    const [openedWith, setOpenedWith] = useState<Draft>(draft);
    const [error, setError] = useState<DraftError | null>(null);
    const errorId = useId();
    const [month, setMonth] = useState<Date>(() => new Date());

    const now = new Date();
    const earliest = retentionStart(retentionDays, now);
    const lastMonth = startOfMonth(addMonths(now, -1));
    const firstMonth = earliest < lastMonth ? earliest : lastMonth;
    const resolved = resolveTimeRange(value, now);
    const label = timeRangeLabel(value, presets, now);
    const availablePresets = presets.filter((preset) => preset.ms <= days(retentionDays));

    const onOpenChange = (next: boolean) => {
        setOpen(next);
        if (next) {
            const initial = draftFrom(value, earliest);
            setDraft(initial);
            setOpenedWith(initial);
            setMonth(addMonths(resolved.to, -1));
            setError(null);
        }
    };

    const pickPreset = (preset: TimeRangePreset) => {
        onChange({ kind: 'relative', ms: preset.ms });
        setOpen(false);
    };

    const onApply = (e: React.FormEvent) => {
        e.preventDefault();
        if (isSameDraft(draft, openedWith)) {
            setOpen(false);
            return;
        }
        const result = applyDraft(draft, earliest, new Date(), `${noun} older than ${retentionDays} days are deleted. Pick a later range.`);
        if ('error' in result) {
            setError(result.error);
            return;
        }
        onChange(result);
        setOpen(false);
    };

    const onSelectDays = (days: DateRange | undefined) => {
        setError(null);
        setDraft({ days, fromTime: '00:00', toTime: END_OF_DAY });
    };

    const editDraft = (times: Partial<Pick<Draft, 'fromTime' | 'toTime'>>) => {
        setError(null);
        setDraft((prev) => ({ ...prev, ...times }));
    };

    return (
        <Popover open={open} onOpenChange={onOpenChange}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <PopoverTrigger asChild>
                        <Button variant="outline-filled" size="sm" aria-label={`Time range: ${label}`}>
                            <CalendarIcon className="text-icon-secondary" />
                            <span className="whitespace-nowrap tabular-nums">{label}</span>
                        </Button>
                    </PopoverTrigger>
                </TooltipTrigger>
                {!open && (
                    <TooltipContent>
                        <RangeTimestamps value={value} />
                    </TooltipContent>
                )}
            </Tooltip>
            <PopoverContent align={align} className="w-auto rounded-ds-sm border-ds-1 border-border-default bg-surface-overlay p-0 shadow-md">
                <form onSubmit={onApply}>
                    <div className="flex">
                        <ul className="flex w-48 shrink-0 flex-col gap-0.5 border-r border-border-muted p-1" aria-label="Presets">
                            {availablePresets.map((preset) => {
                                const selected = value.kind === 'relative' && value.ms === preset.ms;
                                return (
                                    <li key={preset.ms}>
                                        <button
                                            type="button"
                                            onClick={() => pickPreset(preset)}
                                            className={cn(
                                                'flex h-7 w-full items-center gap-2 rounded-ds-xs px-2 text-left text-text-default outline-none hover:bg-state-hover hover:text-text-strong focus-visible:bg-state-hover',
                                                selected ? 'type-text-medium-sm text-text-strong' : 'type-text-regular-sm'
                                            )}
                                        >
                                            <span className="flex w-8 shrink-0">
                                                <Badge variant="secondary">{shortDurationLabel(preset.ms)}</Badge>
                                            </span>
                                            <span className="grow">{preset.label}</span>
                                            {selected && <Check className="size-3.5 text-icon-default" />}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                        <div className="flex flex-col items-center gap-3 p-3">
                            <Calendar
                                mode="range"
                                resetOnSelect
                                numberOfMonths={2}
                                hideNavigation={earliest >= lastMonth}
                                selected={draft.days}
                                onSelect={onSelectDays}
                                month={month}
                                onMonthChange={setMonth}
                                startMonth={firstMonth}
                                endMonth={now}
                                disabled={[{ before: startOfDay(earliest) }, { after: endOfDay(now) }]}
                            />
                            <div className="flex w-full flex-col gap-1.5">
                                <div className="flex items-center justify-between gap-6">
                                    <DateTimeRow
                                        label="From"
                                        day={draft.days?.from}
                                        time={draft.fromTime}
                                        onTimeChange={(fromTime) => editDraft({ fromTime })}
                                        errorId={error?.field === 'from' ? errorId : undefined}
                                    />
                                    <DateTimeRow
                                        label="To"
                                        day={draft.days?.to ?? draft.days?.from}
                                        time={draft.toTime}
                                        onTimeChange={(toTime) => editDraft({ toTime })}
                                        errorId={error?.field === 'to' ? errorId : undefined}
                                    />
                                </div>
                                {error && (
                                    <p id={errorId} role="alert" className="type-text-regular-xs text-text-danger">
                                        {error.message}
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 border-t border-border-muted px-3 py-2">
                        <Info className="size-3.5 shrink-0 text-icon-secondary" />
                        <p className="grow type-text-regular-xs text-text-muted">
                            {noun} are kept for {retentionDays} days · times in {utcOffsetLabel(now)}
                        </p>
                        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" variant="primary" size="sm">
                            Apply
                        </Button>
                    </div>
                </form>
            </PopoverContent>
        </Popover>
    );
};

const RangeTimestamps: React.FC<{ value: TimeRange }> = ({ value }) => {
    const now = new Date();
    const { from, to } = resolveTimeRange(value, now);
    return (
        <span className="tabular-nums">
            {fullTimestamp(from)} → {fullTimestamp(to)} ({utcOffsetLabel(now)})
        </span>
    );
};

interface TimeFieldProps {
    label: string;
    time: string;
    onTimeChange: (value: string) => void;
    errorId?: string | undefined;
}

const DateTimeRow: React.FC<TimeFieldProps & { day: Date | undefined }> = ({ day, ...field }) => (
    <div className="flex items-center gap-2">
        <span className="type-text-regular-sm text-text-secondary">{field.label}</span>
        <span className={cn('type-text-regular-sm tabular-nums', day ? 'text-text-strong' : 'text-text-muted')}>
            {day ? format(day, 'MMM d, yyyy') : 'Pick a day'}
        </span>
        <TimeInput {...field} />
    </div>
);

const TimeInput: React.FC<TimeFieldProps> = ({ label, time, onTimeChange, errorId }) => {
    const ref = useRef<HTMLInputElement>(null);

    const openPicker = () => {
        const input = ref.current;
        if (!input) {
            return;
        }
        try {
            input.showPicker();
        } catch {
            // Safari and Firefox have no picker for time inputs; focusing lets the user type.
            input.focus();
        }
    };

    return (
        <div className="w-fit [&_input::-webkit-calendar-picker-indicator]:hidden">
            <InputGroup size="sm">
                <InputGroupInput
                    ref={ref}
                    type="time"
                    value={time}
                    onChange={(e) => onTimeChange(e.target.value)}
                    aria-label={`${label} time`}
                    aria-invalid={errorId ? true : undefined}
                    aria-describedby={errorId}
                />
                <InputGroupAddon align="inline-end">
                    <InputGroupButton label={`Pick ${label.toLowerCase()} time`} onClick={openPicker}>
                        <Clock />
                    </InputGroupButton>
                </InputGroupAddon>
            </InputGroup>
        </div>
    );
};
