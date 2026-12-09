import { Popover } from '@base-ui/react';
import { ChevronRight } from 'lucide-react';
import { Fragment, useRef, useState } from 'react';

import { cn } from '../../lib/cn';

export interface FilterNavMenuItem {
    value: string;
    label: string;
    selectedCount?: number;
}

export interface FilterNavMenuPaneProps {
    anchor: React.RefObject<HTMLElement | null>;
    open: true;
    onOpenChange: (open: boolean) => void;
    side: 'right';
    focusSearchOnOpen: boolean;
    onBack: () => void;
}

export interface FilterNavMenuProps {
    trigger: React.ReactElement;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    items: FilterNavMenuItem[];
    /** Render a `FilterMenu` for the open item and spread `paneProps` onto it. */
    renderPane: (value: string, paneProps: FilterNavMenuPaneProps) => React.ReactNode;
    align?: 'start' | 'end';
}

const ROW =
    'flex h-7 w-full cursor-pointer items-center gap-2 rounded-ds-xs px-2 text-left text-ds-sm text-text-default outline-none select-none hover:bg-state-hover hover:text-text-strong focus-visible:bg-state-hover focus-visible:text-text-strong';

export const FilterNavMenu: React.FC<FilterNavMenuProps> = ({ trigger, open, onOpenChange, items, renderPane, align = 'start' }) => {
    const [openValue, setOpenValue] = useState<string | null>(null);
    const [viaKeyboard, setViaKeyboard] = useState(false);
    const [keyboardOpens, setKeyboardOpens] = useState(0);
    const anchorRef = useRef<HTMLElement | null>(null);
    const firstRowRef = useRef<HTMLButtonElement>(null);

    const openPane = (value: string, row: HTMLElement, keyboard: boolean) => {
        if (value === openValue && !keyboard) {
            return;
        }
        anchorRef.current = row;
        setViaKeyboard(keyboard);
        setOpenValue(value);
        if (keyboard) {
            setKeyboardOpens((count) => count + 1);
        }
    };
    const closePane = () => {
        setOpenValue(null);
        anchorRef.current?.focus();
    };
    const moveRow = (row: HTMLElement, step: 1 | -1) => {
        const rows = Array.from(row.parentElement?.querySelectorAll<HTMLButtonElement>('[data-filter-nav-row]') ?? []);
        rows[(rows.indexOf(row as HTMLButtonElement) + step + rows.length) % rows.length]?.focus();
    };

    const handleOpenChange = (next: boolean) => {
        onOpenChange(next);
        if (!next) {
            setOpenValue(null);
        }
    };

    return (
        <Popover.Root
            open={open}
            onOpenChange={handleOpenChange}
            // Non-modal so the side pane's search can take focus without the list trapping it.
            modal={false}
        >
            <Popover.Trigger
                render={trigger}
                onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' && !open) {
                        e.preventDefault();
                        handleOpenChange(true);
                    }
                }}
            />
            <Popover.Portal>
                <Popover.Positioner side="bottom" align={align} sideOffset={4} className="isolate z-50">
                    <Popover.Popup
                        initialFocus={firstRowRef}
                        className="flex min-w-56 max-w-80 flex-col rounded-ds-sm border-ds-1 border-border-default bg-surface-overlay p-1 shadow-md outline-none"
                    >
                        {items.map((item, index) => (
                            <button
                                key={item.value}
                                ref={index === 0 ? firstRowRef : undefined}
                                type="button"
                                data-filter-nav-row
                                aria-haspopup="listbox"
                                aria-expanded={openValue === item.value}
                                className={cn(ROW, openValue === item.value && 'bg-state-hover text-text-strong')}
                                onPointerEnter={(e) => openPane(item.value, e.currentTarget, false)}
                                onClick={(e) => openPane(item.value, e.currentTarget, false)}
                                onKeyDown={(e) => {
                                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                                        e.preventDefault();
                                        moveRow(e.currentTarget, e.key === 'ArrowDown' ? 1 : -1);
                                    } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
                                        e.preventDefault();
                                        openPane(item.value, e.currentTarget, true);
                                    }
                                }}
                            >
                                <span className="shrink-0">{item.label}</span>
                                <span className="ml-auto shrink-0 text-text-secondary">{Boolean(item.selectedCount) && `${item.selectedCount} selected`}</span>
                                <ChevronRight className="size-3 shrink-0 text-icon-secondary" />
                            </button>
                        ))}
                        {openValue !== null && (
                            // A keyboard open remounts the pane so its search takes focus again.
                            <Fragment key={`${openValue}-${keyboardOpens}`}>
                                {renderPane(openValue, {
                                    anchor: anchorRef,
                                    open: true,
                                    onOpenChange: (next) => {
                                        if (!next) {
                                            closePane();
                                        }
                                    },
                                    side: 'right',
                                    focusSearchOnOpen: viaKeyboard,
                                    onBack: closePane
                                })}
                            </Fragment>
                        )}
                    </Popover.Popup>
                </Popover.Positioner>
            </Popover.Portal>
        </Popover.Root>
    );
};
