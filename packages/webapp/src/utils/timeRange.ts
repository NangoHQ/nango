import { format, isSameDay, isSameYear, isValid, startOfDay } from 'date-fns';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type TimeRange = { kind: 'relative'; ms: number } | { kind: 'fixed'; from: Date; to: Date };

export interface TimeRangePreset {
    label: string;
    ms: number;
}

export const minutes = (n: number) => n * MINUTE;
export const hours = (n: number) => n * HOUR;
export const days = (n: number) => n * DAY;

export function formatDuration(ms: number): string {
    if (ms % DAY === 0 && ms > DAY) {
        return `${ms / DAY}d`;
    }
    if (ms % HOUR === 0) {
        return `${ms / HOUR}h`;
    }
    return `${Math.max(1, Math.round(ms / MINUTE))}m`;
}

export function shortDurationLabel(ms: number): string {
    if (ms % DAY === 0) {
        return `${ms / DAY}d`;
    }
    if (ms % HOUR === 0) {
        return `${ms / HOUR}h`;
    }
    return `${Math.round(ms / MINUTE)}m`;
}

const units: Record<string, number> = { m: MINUTE, h: HOUR, d: DAY };

export function parseDuration(value: string): number | null {
    const match = /^(\d+)([mhd])$/.exec(value);
    const unit = match?.[2] ? units[match[2]] : undefined;
    if (!match || !unit) {
        return null;
    }
    const ms = Number(match[1]) * unit;
    return ms > 0 ? ms : null;
}

export function roundDuration(ms: number): number {
    if (ms < HOUR) {
        return Math.max(1, Math.round(ms / MINUTE)) * MINUTE;
    }
    if (ms < DAY) {
        return Math.round(ms / HOUR) * HOUR;
    }
    return Math.round(ms / DAY) * DAY;
}

export interface TimeRangeParams {
    period: string | null;
    from: number | null;
    to: number | null;
    live: boolean | null;
}

function isValidRange(range: TimeRange, now: Date): boolean {
    const { from, to } = resolveTimeRange(range, now);
    return isValid(from) && isValid(to) && from < to;
}

// Older links carry `period=<from>,<to>`, which slid with the clock unless `live=false`.
function parseRange({ period, from, to, live }: TimeRangeParams, fallback: TimeRange, now: Date): TimeRange {
    if (from !== null && to !== null) {
        return { kind: 'fixed', from: new Date(from), to: new Date(to) };
    }
    if (period) {
        const ms = parseDuration(period);
        if (ms) {
            return { kind: 'relative', ms };
        }
        const [legacyFrom, legacyTo] = period.split(',').map(Number);
        if (legacyFrom && legacyTo) {
            return live === false
                ? { kind: 'fixed', from: new Date(legacyFrom), to: new Date(legacyTo) }
                : { kind: 'relative', ms: roundDuration(legacyTo - legacyFrom) };
        }
    }
    return live === false ? freeze(fallback, now) : fallback;
}

export function parseTimeRange(params: TimeRangeParams, fallback: TimeRange, now = new Date()): TimeRange {
    const range = parseRange(params, fallback, now);
    return isValidRange(range, now) ? range : fallback;
}

export function isLegacyTimeRange({ period, live }: TimeRangeParams): boolean {
    return live !== null || Boolean(period?.includes(','));
}

export function timeRangeToParams(range: TimeRange): TimeRangeParams {
    return range.kind === 'relative'
        ? { period: formatDuration(range.ms), from: null, to: null, live: null }
        : { period: null, from: range.from.getTime(), to: range.to.getTime(), live: null };
}

export function serializeTimeRange(range: TimeRange): string {
    return range.kind === 'relative' ? formatDuration(range.ms) : `${range.from.getTime()},${range.to.getTime()}`;
}

export function resolveTimeRange(range: TimeRange, now = new Date()): { from: Date; to: Date } {
    return range.kind === 'relative' ? { from: new Date(now.getTime() - range.ms), to: now } : { from: range.from, to: range.to };
}

export function freeze(range: TimeRange, now = new Date()): Extract<TimeRange, { kind: 'fixed' }> {
    return { kind: 'fixed', ...resolveTimeRange(range, now) };
}

export function isSameTimeRange(a: TimeRange, b: TimeRange): boolean {
    return serializeTimeRange(a) === serializeTimeRange(b);
}

export function relativeLabel(ms: number, presets: TimeRangePreset[]): string {
    const preset = presets.find((p) => p.ms === ms);
    if (preset) {
        return preset.label;
    }
    if (ms % DAY === 0 && ms > DAY) {
        return `Last ${ms / DAY} days`;
    }
    if (ms % HOUR === 0) {
        return ms === HOUR ? 'Last hour' : `Last ${ms / HOUR} hours`;
    }
    const m = Math.max(1, Math.round(ms / MINUTE));
    return m === 1 ? 'Last minute' : `Last ${m} minutes`;
}

const isWholeDays = (from: Date, to: Date) => from.getTime() === startOfDay(from).getTime() && to.getTime() === startOfDay(to).getTime();

function dayLabel(date: Date, now: Date): string {
    return isSameYear(date, now) ? format(date, 'MMM d') : format(date, 'MMM d, yyyy');
}

/** A whole-day range ends at the next midnight, so its last day is the one before `to`. */
export function fixedLabel(from: Date, to: Date, now = new Date()): string {
    if (isWholeDays(from, to)) {
        const lastDay = new Date(to.getTime() - 1);
        return isSameDay(from, lastDay) ? dayLabel(from, now) : `${dayLabel(from, now)} → ${dayLabel(lastDay, now)}`;
    }
    if (isSameDay(from, to)) {
        return `${dayLabel(from, now)}, ${format(from, 'HH:mm')} → ${format(to, 'HH:mm')}`;
    }
    return `${dayLabel(from, now)} ${format(from, 'HH:mm')} → ${dayLabel(to, now)} ${format(to, 'HH:mm')}`;
}

export function timeRangeLabel(range: TimeRange, presets: TimeRangePreset[], now = new Date()): string {
    return range.kind === 'relative' ? relativeLabel(range.ms, presets) : fixedLabel(range.from, range.to, now);
}

export function utcOffsetLabel(date = new Date()): string {
    return `UTC${format(date, 'xxx')}`;
}

export function fullTimestamp(date: Date): string {
    return format(date, 'MMM d, yyyy, HH:mm:ss');
}

export function retentionStart(retentionDays: number, now = new Date()): Date {
    return new Date(now.getTime() - retentionDays * DAY);
}
