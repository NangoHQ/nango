import { Outlet } from '@tanstack/react-router';
import { FocusTrap } from 'focus-trap-react';
import { useRef } from 'react';
import { useClickAway, useKeyPressEvent } from 'react-use';

import { triggerClose } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import { useGlobal } from '@/lib/store';
import { useAppliedTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import NangoLogoSVG from '@/svg/logo.svg?react';
import { ThemePendingSpinner } from './ThemePendingSpinner';

import type { FocusTrapProps } from 'focus-trap-react';

// focus-trap-react re-exports its option type only as the prop's type, not a named export.
type FocusTrapOptions = NonNullable<FocusTrapProps['focusTrapOptions']>;

// Trap focus inside the dialog while leaving Layout's own Escape / click-away close handlers in
// charge: don't deactivate on Escape, and let outside clicks through. On open, move focus onto the
// dialog's content container so keyboard/SR users land inside the dialog — and, because Connect UI
// renders inside an iframe, focusing an element within it is what pulls focus into the iframe at all.
// initialFocus / fallbackFocus must resolve to a REAL focusable element inside the trap: the
// `display:contents` wrapper below has no layout box and cannot receive focus, so both point at the
// content container (tabIndex=-1), not the wrapper.
const focusTrapOptions = {
    escapeDeactivates: false,
    allowOutsideClick: true,
    initialFocus: '#connect-ui-dialog-content',
    fallbackFocus: '#connect-ui-dialog-content'
} satisfies FocusTrapOptions;

export const Layout: React.FC = () => {
    const ref = useRef<HTMLDivElement>(null);

    const { isEmbedded, settings, isAuthLink } = useGlobal();
    const { t } = useI18n();
    const { isPending } = useAppliedTheme();
    const showWatermark = settings?.showWatermark ?? false;

    useClickAway(ref, (event: MouseEvent | TouchEvent) => {
        if (isPending) return;

        const target = event.target instanceof Element ? event.target : null;

        if (target?.closest('[data-slot="select-content"]')) return;

        if (target === document.documentElement) {
            const rect = ref.current?.getBoundingClientRect();
            if (rect) {
                const point = 'changedTouches' in event ? event.changedTouches[0] : event;
                if (point.clientX >= rect.left && point.clientX <= rect.right && point.clientY >= rect.top && point.clientY <= rect.bottom) {
                    return;
                }
            }
        }

        triggerClose('click:outside');
    });

    useKeyPressEvent('Escape', () => {
        triggerClose('click:outside');
    });

    const dialog = (
        <div
            ref={ref}
            aria-label={t('common.dialogLabel')}
            aria-labelledby="connect-ui-title"
            aria-modal="true"
            className={cn(
                'flex flex-col overflow-hidden bg-surface-panel text-text-default',
                isEmbedded
                    ? 'h-screen w-screen max-w-[450px] max-h-[650px] rounded-ds-md border border-border-default'
                    : 'w-full h-full sm:w-[450px] sm:h-[650px] sm:rounded-ds-md sm:border sm:border-border-default sm:shadow-container-panel',
                // Hide the dialog rather than skip rendering it: the code inside fetches the theme.
                isPending && 'opacity-0'
            )}
            id="connect-ui-dialog"
            role="dialog"
            tabIndex={-1}
        >
            <FocusTrap active={!isPending} focusTrapOptions={focusTrapOptions}>
                <div className="contents">
                    <div className="flex-1 min-h-0 flex flex-col outline-none" id="connect-ui-dialog-content" tabIndex={-1}>
                        <Outlet />
                    </div>
                    {showWatermark && (
                        <div className="h-[60px] shrink-0 flex items-center justify-center px-10 bg-surface-panel-muted border-t-[0.5px] border-border-default">
                            <a
                                className="inline-flex items-center gap-1 rounded-ds-xs text-ds-xs text-text-secondary outline-none focus-visible:shadow-focus-outline-default"
                                href="https://www.nango.dev?utm_source=connectui"
                                rel="noopener noreferrer"
                                target="_blank"
                            >
                                Secured by
                                <NangoLogoSVG aria-hidden="true" className="h-3.5 w-auto text-icon-secondary" />
                            </a>
                        </div>
                    )}
                </div>
            </FocusTrap>
        </div>
    );

    return (
        <>
            {isEmbedded ? (
                dialog
            ) : (
                <div
                    className={cn(
                        'absolute h-screen w-screen overflow-hidden flex flex-col justify-center items-center sm:p-14',
                        isAuthLink ? 'bg-surface-canvas' : 'bg-surface-scrim'
                    )}
                >
                    {dialog}
                </div>
            )}
            {isPending && <ThemePendingSpinner />}
        </>
    );
};
