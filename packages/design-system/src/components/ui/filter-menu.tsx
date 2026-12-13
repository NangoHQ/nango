import { Combobox } from '@base-ui/react';
import { CheckIcon, ChevronRight, Info, MinusIcon, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { cn } from '../../lib/cn';
import { LinkButton } from './link-button';
import { Spinner } from './spinner';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

export interface FilterMenuOption {
    value: string;
    label: string;
    icon?: React.ReactNode;
    mono?: boolean;
    hint?: string;
    children?: FilterMenuOption[];
}

export interface FilterMenuAction {
    label: string;
    onSelect: () => void;
}

export type FilterCheckState = 'checked' | 'indeterminate' | 'unchecked';

export const toggled = <T extends string>(selected: T[], value: T): T[] =>
    selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value];

interface FilterMenuBaseProps {
    label: string;
    trigger?: React.ReactElement;
    /** Ignored when `trigger` is set. */
    anchor?: React.RefObject<HTMLElement | null>;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    options: FilterMenuOption[];
    searchable?: boolean;
    searchPlaceholder?: string;
    /** Passing it turns off the menu's own filtering: the caller filters `options`. */
    onSearchChange?: (search: string) => void;
    loading?: boolean;
    error?: boolean;
    onRetry?: () => void;
    note?: React.ReactNode;
    hasMore?: boolean;
    loadingMore?: boolean;
    onLoadMore?: () => void;
    actions?: FilterMenuAction[];
    side?: 'bottom' | 'right';
    align?: 'start' | 'end';
    /** Off when a hover opens the menu, so moving the pointer past it can't steal focus or reset the search. */
    focusSearchOnOpen?: boolean;
    onBack?: () => void;
}

export interface FilterMenuMultipleProps extends FilterMenuBaseProps {
    mode?: 'multiple';
    selected: string[];
    onToggle: (value: string) => void;
    onClear: () => void;
    checkState?: (value: string) => FilterCheckState;
    max?: number;
}

export interface FilterMenuSingleProps extends FilterMenuBaseProps {
    mode: 'single';
    value: string | null;
    onValueChange: (value: string | null) => void;
    clearable?: boolean;
}

export type FilterMenuProps = FilterMenuMultipleProps | FilterMenuSingleProps;

// The search bar's height, and the popup border plus list padding. Change them with those classes, or a side pane's first row drifts off its row.
const SEARCH_BAR_PX = 32;
const POPUP_INSET_PX = 5;
const LOAD_MORE_THRESHOLD_PX = 48;
// Action rows share the listbox with options so arrow keys reach them; this prefix keeps their values apart.
const ACTION_PREFIX = '\u0000action:';

interface Row {
    option: FilterMenuOption;
    depth: 0 | 1;
    expandable: boolean;
}

const ROW =
    'flex h-7 w-full cursor-pointer items-center gap-2 rounded-ds-xs px-2 text-ds-sm text-text-default outline-none select-none data-highlighted:bg-state-hover data-highlighted:text-text-strong data-disabled:cursor-not-allowed data-disabled:opacity-50';

function matches(option: FilterMenuOption, query: string) {
    return option.label.toLowerCase().includes(query);
}

function buildRows(options: FilterMenuOption[], expanded: Set<string>, query: string): Row[] {
    const rows: Row[] = [];
    for (const option of options) {
        const children = option.children ?? [];
        const childMatches = query && !matches(option, query) ? children.filter((child) => matches(child, query)) : children;
        if (query && !matches(option, query) && childMatches.length === 0) {
            continue;
        }
        rows.push({ option, depth: 0, expandable: children.length > 0 });
        const open = query ? childMatches.length > 0 : expanded.has(option.value);
        if (open) {
            for (const child of childMatches) {
                rows.push({ option: child, depth: 1, expandable: false });
            }
        }
    }
    return rows;
}

const CheckMark: React.FC<{ state: FilterCheckState }> = ({ state }) => (
    <span aria-hidden className="ml-auto flex size-3.5 shrink-0 items-center justify-center text-icon-default">
        {state === 'checked' && <CheckIcon className="size-3.5" />}
        {state === 'indeterminate' && <MinusIcon className="size-3.5" />}
    </span>
);

const EmptyState: React.FC<{ loading: boolean; error: boolean; searching: boolean; onRetry?: (() => void) | undefined }> = ({
    loading,
    error,
    searching,
    onRetry
}) => {
    if (loading) {
        return (
            <div className="flex justify-center py-3">
                <Spinner size="sm" className="text-icon-secondary" />
            </div>
        );
    }
    if (error) {
        return (
            <div className="flex flex-col items-center gap-1 px-2 py-3 text-ds-xs text-text-muted">
                <span aria-hidden>Couldn&apos;t load values</span>
                {onRetry && (
                    <LinkButton tone="accent" size="sm" onClick={onRetry}>
                        Try again
                    </LinkButton>
                )}
            </div>
        );
    }
    return (
        <div aria-hidden className="px-2 py-3 text-center text-ds-xs text-text-muted">
            {searching ? 'No matches' : 'No values'}
        </div>
    );
};

export const FilterMenu: React.FC<FilterMenuProps> = (props) => {
    const {
        label,
        trigger,
        anchor,
        open,
        onOpenChange,
        options,
        searchable = false,
        searchPlaceholder = 'Search…',
        onSearchChange,
        loading = false,
        error = false,
        onRetry,
        note,
        hasMore = false,
        loadingMore = false,
        onLoadMore,
        actions = [],
        side = 'bottom',
        align = 'start',
        focusSearchOnOpen = true,
        onBack
    } = props;
    const single = props.mode === 'single';
    const selected = useMemo(() => {
        if (props.mode === 'single') {
            return props.value === null ? [] : [props.value];
        }
        return props.selected;
    }, [props]);
    const checkState = (value: string): FilterCheckState => {
        if (props.mode !== 'single' && props.checkState) {
            return props.checkState(value);
        }
        return selected.includes(value) ? 'checked' : 'unchecked';
    };
    const max = props.mode === 'single' ? undefined : props.max;

    const inputRef = useRef<HTMLInputElement>(null);
    const [search, setSearch] = useState('');
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const highlighted = useRef<string | undefined>(undefined);
    // Base UI reports `autoHighlight` and a list update under the user's highlight with the same reason, so track the user instead.
    const navigatedSinceTyping = useRef(false);
    // `loadingMore` lags a render behind, so two scroll events can both see it false and load the same page twice.
    const loadRequested = useRef(false);
    useEffect(() => {
        loadRequested.current = false;
    }, [options.length, loadingMore]);
    // Base UI closes a single-select menu again after an action row's `onSelect`, which would undo whatever that opened.
    const closedByAction = useRef(false);
    const [list, setList] = useState<HTMLDivElement | null>(null);
    // A failed page leaves `options` as they were; loading again at the same length would retry it in a loop.
    const requestedAtLength = useRef<number | null>(null);
    const [highlightedValue, setHighlightedValue] = useState<string | undefined>(undefined);

    const query = onSearchChange ? '' : search.trim().toLowerCase();
    const rows = useMemo(() => buildRows(options, expanded, query), [options, expanded, query]);
    const actionValues = actions.map((_, i) => `${ACTION_PREFIX}${i}`);
    const values = [...rows.map((row) => row.option.value), ...actionValues];
    const labels = new Map([
        ...rows.map((row) => [row.option.value, row.option.label] as const),
        ...actions.map((a, i) => [actionValues[i], a.label] as const)
    ]);
    const maxed = max !== undefined && selected.length >= max;
    // `checkState` can tick a row that isn't in `selected`. Base UI's value must match, or the row reads as unselected.
    const checkedRows = options.flatMap((o) => [o, ...(o.children ?? [])]).filter((o) => checkState(o.value) === 'checked');
    const multiValue = [...new Set([...selected, ...checkedRows.map((o) => o.value)])];

    const handleOpenChange = (next: boolean, details?: { reason: string; event: Event }) => {
        // Base UI counts a press on the anchor row as outside, so clicking the row would close and reopen the pane.
        if (!next && details?.reason === 'outside-press' && details.event.target instanceof Node && anchor?.current?.contains(details.event.target)) {
            return;
        }
        if (!next && closedByAction.current) {
            closedByAction.current = false;
            return;
        }
        if (next) {
            closedByAction.current = false;
            loadRequested.current = false;
            requestedAtLength.current = null;
            setExpanded(new Set(options.filter((option) => checkState(option.value) === 'indeterminate').map((option) => option.value)));
        } else {
            setSearch('');
            onSearchChange?.('');
        }
        onOpenChange(next);
    };

    const runAction = (value: string) => {
        const action = actions[Number(value.slice(ACTION_PREFIX.length))];
        handleOpenChange(false);
        closedByAction.current = single;
        action?.onSelect();
    };

    const setGroupOpen = (value: string, groupOpen: boolean) => {
        setExpanded((current) => {
            const next = new Set(current);
            if (groupOpen) {
                next.add(value);
            } else {
                next.delete(value);
            }
            return next;
        });
    };

    const loadMoreNearEnd = (el: HTMLDivElement) => {
        if (
            hasMore &&
            !loading &&
            !loadingMore &&
            onLoadMore &&
            !loadRequested.current &&
            el.scrollHeight - el.scrollTop - el.clientHeight < LOAD_MORE_THRESHOLD_PX
        ) {
            loadRequested.current = true;
            requestedAtLength.current = options.length;
            onLoadMore();
        }
    };

    // A list too short to scroll never fires `onScroll`, so check again whenever the rows change.
    useEffect(() => {
        if (!list || requestedAtLength.current === options.length) {
            return;
        }
        // Rows have no height until the next frame, so an immediate measure loads a page on every open.
        const frame = requestAnimationFrame(() => loadMoreNearEnd(list));
        return () => cancelAnimationFrame(frame);
        // oxlint-disable-next-line react/exhaustive-deps
    }, [list, rows.length, options.length, hasMore, loading, loadingMore]);

    const sharedRootProps = {
        items: values,
        filter: null,
        autoHighlight: searchable,
        itemToStringLabel: (value: string) => labels.get(value) ?? value,
        inputValue: search,
        onInputValueChange: (value: string, details: { reason: string }) => {
            // Base UI empties the search after a pick, or fills it with the picked label; keep what was typed.
            if (details.reason === 'input-clear' || details.reason === 'item-press') {
                return;
            }
            setSearch(value);
            navigatedSinceTyping.current = false;
            requestedAtLength.current = null;
            onSearchChange?.(value);
        },
        open,
        onOpenChange: handleOpenChange,
        onItemHighlighted: (value: string | undefined, details: { reason: string }) => {
            highlighted.current = value;
            if (details.reason !== 'none') {
                navigatedSinceTyping.current = true;
            }
            setHighlightedValue(value);
        }
    };

    // Outside the list: a listbox may hold only options, so a message or button there is never announced.
    const emptyState = <EmptyState loading={loading} error={error} searching={Boolean(search.trim())} onRetry={onRetry} />;
    let status = '';
    if (!loading && error) {
        status = 'Couldn’t load values';
    } else if (!loading && rows.length === 0) {
        status = search.trim() ? 'No matches' : 'No values';
    }

    const content = (
        <>
            {trigger && <Combobox.Trigger render={trigger} />}
            <Combobox.Portal>
                <Combobox.Positioner
                    anchor={trigger ? undefined : anchor}
                    side={side}
                    align={align}
                    sideOffset={4}
                    alignOffset={side === 'right' ? -(POPUP_INSET_PX + (searchable ? SEARCH_BAR_PX : 0)) : 0}
                    className="isolate z-50"
                >
                    <Combobox.Popup
                        initialFocus={focusSearchOnOpen}
                        onPointerEnter={focusSearchOnOpen ? undefined : () => inputRef.current?.focus()}
                        className="flex max-h-[min(26rem,var(--available-height))] w-max min-w-56 max-w-96 flex-col overflow-hidden rounded-ds-sm border-ds-1 border-border-default bg-surface-overlay shadow-md outline-none"
                    >
                        <div className={cn('flex h-8 shrink-0 items-center gap-1.5 border-b border-border-muted px-2', !searchable && 'sr-only')}>
                            <Search className="size-3.5 shrink-0 text-icon-secondary" />
                            <Combobox.Input
                                ref={inputRef}
                                aria-label={searchable ? `Search ${label.toLowerCase()}` : label}
                                placeholder={searchPlaceholder}
                                className="min-w-0 flex-1 bg-transparent text-ds-sm text-text-strong outline-none placeholder:text-text-placeholder"
                                onKeyDown={(e) => {
                                    if (onBack && e.key === 'ArrowLeft' && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0) {
                                        e.preventDefault();
                                        onBack();
                                        return;
                                    }
                                    // Safari sends keyCode 229 for the Enter that confirms IME text; that and a modified Enter aren't picks.
                                    if (
                                        e.key === 'Enter' &&
                                        (e.nativeEvent.isComposing || e.keyCode === 229 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey)
                                    ) {
                                        return;
                                    }
                                    // Until a server search returns, the rows are the previous search's.
                                    if (e.key === 'Enter' && onSearchChange && loading) {
                                        e.preventDefault();
                                        e.preventBaseUIHandler();
                                        return;
                                    }
                                    // `autoHighlight` misses rows that arrive after typing stops, as server search results do,
                                    // and lands on a parent listed only for its matching children.
                                    if (e.key === 'Enter' && (!highlighted.current || !navigatedSinceTyping.current) && search.trim()) {
                                        // At the limit, typing then Enter more likely means "add" than "untick the ticked match".
                                        if (maxed) {
                                            e.preventDefault();
                                            e.preventBaseUIHandler();
                                            return;
                                        }
                                        const first = rows.find((r) => !query || matches(r.option, query))?.option.value;
                                        if (first || loading) {
                                            e.preventDefault();
                                            e.preventBaseUIHandler();
                                        }
                                        if (!first) {
                                            return;
                                        }
                                        if (props.mode === 'single') {
                                            props.onValueChange(first);
                                            handleOpenChange(false);
                                        } else {
                                            props.onToggle(first);
                                        }
                                        return;
                                    }
                                    const group = highlighted.current;
                                    if (!group || search || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) {
                                        return;
                                    }
                                    const row = rows.find((r) => r.option.value === group);
                                    if (row?.expandable) {
                                        e.preventDefault();
                                        setGroupOpen(group, e.key === 'ArrowRight');
                                    }
                                }}
                            />
                            {loading && <Spinner size="sm" className="text-icon-secondary" />}
                        </div>
                        {/* Stays mounted with changing text: screen readers skip a live region that arrives already filled. */}
                        <div role="status" className="sr-only">
                            {status}
                        </div>
                        {maxed && <div className="px-3 py-1.5 text-ds-xs text-text-warning">Up to {max} values</div>}
                        {rows.length === 0 && emptyState}
                        <Combobox.List
                            ref={onLoadMore ? setList : undefined}
                            className={cn('min-h-0 flex-1 overflow-y-auto p-1', rows.length === 0 && actions.length === 0 && 'p-0')}
                            onScroll={onLoadMore ? (e) => loadMoreNearEnd(e.currentTarget) : undefined}
                        >
                            {rows.map(({ option, depth, expandable }) => {
                                const state = checkState(option.value);
                                const groupOpen = expanded.has(option.value) || Boolean(query);
                                const item = (
                                    <Combobox.Item
                                        key={option.value}
                                        value={option.value}
                                        disabled={maxed && state === 'unchecked'}
                                        className={cn(ROW, depth === 1 && 'pl-8 text-text-secondary')}
                                    >
                                        {expandable && (
                                            <span
                                                aria-hidden
                                                className="-ml-1 flex size-4 shrink-0 items-center justify-center rounded-ds-xs text-icon-secondary hover:bg-state-hover"
                                                onPointerDown={(e) => e.stopPropagation()}
                                                onPointerUp={(e) => e.stopPropagation()}
                                                onMouseUp={(e) => e.stopPropagation()}
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    setGroupOpen(option.value, !groupOpen);
                                                }}
                                            >
                                                <ChevronRight className={cn('size-3 transition-transform duration-100', groupOpen && 'rotate-90')} />
                                            </span>
                                        )}
                                        {!expandable && depth === 0 && options.some((o) => o.children?.length) && <span className="-ml-1 size-4 shrink-0" />}
                                        {option.icon}
                                        <span
                                            className={cn(
                                                'truncate',
                                                option.mono && 'font-mono text-ds-xs',
                                                state !== 'unchecked' && 'font-ds-medium text-text-strong'
                                            )}
                                        >
                                            {option.label}
                                        </span>
                                        {option.hint && <Info aria-hidden className="size-3 shrink-0 text-icon-secondary" />}
                                        {/* `option` can't carry aria-expanded, so the group and partial states are read out as text. */}
                                        {(expandable || state === 'indeterminate') && (
                                            <span className="sr-only">
                                                {state === 'indeterminate' && ', partly selected'}
                                                {expandable && (groupOpen ? ', expanded' : ', collapsed')}
                                            </span>
                                        )}
                                        <CheckMark state={state} />
                                    </Combobox.Item>
                                );
                                if (!option.hint) {
                                    return item;
                                }
                                // Opens on highlight, so keyboard users see the hint too.
                                return (
                                    <Tooltip key={option.value} open={open && highlightedValue === option.value}>
                                        <TooltipTrigger asChild>{item}</TooltipTrigger>
                                        <TooltipContent side="right" sideOffset={8}>
                                            {option.hint}
                                        </TooltipContent>
                                    </Tooltip>
                                );
                            })}
                            {loadingMore && rows.length > 0 && (
                                <div className="flex justify-center py-2">
                                    <Spinner size="sm" className="text-icon-secondary" />
                                </div>
                            )}
                            {actions.length > 0 && (
                                <>
                                    <Combobox.Separator aria-hidden className="-mx-1 my-1 h-px bg-border-muted" />
                                    {actions.map((action, i) => (
                                        <Combobox.Item key={actionValues[i]} value={actionValues[i]} className={ROW}>
                                            {action.label}
                                        </Combobox.Item>
                                    ))}
                                </>
                            )}
                        </Combobox.List>
                        {rows.length > 0 && error && emptyState}
                        {note && rows.length > 0 && <div className="shrink-0 px-3 pb-1.5 text-ds-xs text-text-muted">{note}</div>}
                        {selected.length > 0 && (props.mode !== 'single' || props.clearable !== false) && (
                            <div className="flex shrink-0 items-center justify-between border-t border-border-muted px-2 py-1.5">
                                <LinkButton
                                    tone="accent"
                                    size="sm"
                                    onClick={() => {
                                        if (props.mode === 'single') {
                                            props.onValueChange(null);
                                            handleOpenChange(false);
                                        } else {
                                            props.onClear();
                                        }
                                    }}
                                >
                                    Clear
                                </LinkButton>
                                {!single && <span className="text-ds-xs text-text-muted">{selected.length} selected</span>}
                            </div>
                        )}
                    </Combobox.Popup>
                </Combobox.Positioner>
            </Combobox.Portal>
        </>
    );

    if (props.mode === 'single') {
        return (
            <Combobox.Root
                {...sharedRootProps}
                value={props.value}
                onValueChange={(next: string | null) => {
                    if (next?.startsWith(ACTION_PREFIX)) {
                        runAction(next);
                        return;
                    }
                    if (next !== null) {
                        props.onValueChange(next);
                    }
                }}
            >
                {content}
            </Combobox.Root>
        );
    }

    const { onToggle } = props;
    return (
        <Combobox.Root
            {...sharedRootProps}
            multiple
            value={multiValue}
            onValueChange={(next: string[]) => {
                const changed = next.find((v) => !multiValue.includes(v)) ?? multiValue.find((v) => !next.includes(v));
                if (!changed) {
                    return;
                }
                if (changed.startsWith(ACTION_PREFIX)) {
                    runAction(changed);
                    return;
                }
                onToggle(changed);
            }}
        >
            {content}
        </Combobox.Root>
    );
};
