import { Fragment, useEffect, useRef } from 'react';

import { DockedPanel, DockedPanelLayout, DockedPanelMain } from '@nangohq/design-system';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface DockedFunctionLayoutProps<T> {
    selected: T | null;
    getKey: (item: T) => string;
    renderPanel: (item: T) => React.ReactNode;
    onClose: () => void;
    children: React.ReactNode;
}

export function DockedFunctionLayout<T>({ selected, getKey, renderPanel, onClose, children }: DockedFunctionLayoutProps<T>) {
    const panelRef = useRef<HTMLElement>(null);
    const returnFocusRef = useRef<HTMLElement | null>(null);
    const selectedKey = selected ? getKey(selected) : null;
    const previousKeyRef = useRef(selectedKey);

    useEffect(() => {
        // Also skips the mount, so loading a page with a function open doesn't move focus.
        if (selectedKey === previousKeyRef.current) {
            return;
        }
        previousKeyRef.current = selectedKey;
        const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const focusInPanel = Boolean(active && panelRef.current?.contains(active));
        if (!selectedKey) {
            // The panel has unmounted by now, so focus that was in it sits on the body.
            if (!active || active === document.body) {
                returnFocusRef.current?.focus({ preventScroll: true });
            }
            returnFocusRef.current = null;
            return;
        }
        if (active && !focusInPanel) {
            returnFocusRef.current = active;
        }
        const target = panelRef.current?.querySelector<HTMLElement>('[data-panel-title]') ?? panelRef.current?.querySelector<HTMLElement>(FOCUSABLE);
        target?.focus({ preventScroll: true });
    }, [selectedKey]);

    const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
        // React bubbles events out of portals, so Escape in a dialog opened from the panel lands here too.
        if (event.key === 'Escape' && event.target instanceof Node && event.currentTarget.contains(event.target)) {
            event.preventDefault();
            onClose();
        }
    };

    return (
        // Cancels DashboardLayout's px-5, which DockedPanelLayout's own px-5 replaces.
        <div className="-mx-5 flex min-h-80 flex-1">
            <DockedPanelLayout edge="inset">
                <DockedPanelMain>
                    {/* `relative` keeps the rows' absolutely positioned sr-only labels inside this scroll box, or they stretch the page. */}
                    <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-y-none">{children}</div>
                </DockedPanelMain>
                {selected && (
                    <DockedPanel
                        ref={panelRef}
                        aria-label="Function details"
                        resizeLabel="Resize function panel"
                        storageKey="nango:functions:panel-width"
                        onKeyDown={onKeyDown}
                    >
                        <Fragment key={selectedKey}>{renderPanel(selected)}</Fragment>
                    </DockedPanel>
                )}
            </DockedPanelLayout>
        </div>
    );
}
