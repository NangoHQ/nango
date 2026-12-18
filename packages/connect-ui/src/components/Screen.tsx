import { Link } from '@tanstack/react-router';
import { ArrowLeft, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { IconButton, LinkButton } from '@nangohq/design-system';

import { triggerClose } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import { useGlobal } from '@/lib/store';
import { cn } from '@/lib/utils';

export interface ScreenProps {
    back?: { to: string; onClick?: () => void } | { to?: undefined; onClick: () => void };
    tile?: React.ReactNode;
    title: React.ReactNode;
    description?: React.ReactNode;
    action?: React.ReactNode;
    footnote?: React.ReactNode;
    centered?: boolean;
    inlineHeader?: boolean;
    hideHeader?: boolean;
    fill?: boolean;
    children?: React.ReactNode;
}

export const ScreenHeader: React.FC<{ back?: ScreenProps['back']; overlay?: boolean }> = ({ back, overlay }) => {
    const { t } = useI18n();
    const isAuthLink = useGlobal((state) => state.isAuthLink);

    return (
        <header className={cn('flex items-center justify-between min-h-5 pt-6 px-8 shrink-0', overlay && 'absolute inset-x-0 top-0 bg-surface-panel')}>
            <BackButton back={back} />

            {!isAuthLink && (
                <IconButton inline label={t('common.close')} size="xs" variant="ghost" onClick={() => triggerClose('click:close')}>
                    <X className="size-3" />
                </IconButton>
            )}
        </header>
    );
};

const BackButton: React.FC<{ back?: ScreenProps['back'] }> = ({ back }) => {
    const { t } = useI18n();

    if (!back) {
        return <span />;
    }
    const icon = <ArrowLeft aria-hidden="true" className="size-5" />;
    if (!back.to) {
        return (
            <LinkButton leftIcon={icon} size="sm" tone="neutral" onClick={back.onClick}>
                {t('common.back')}
            </LinkButton>
        );
    }
    return (
        <LinkButton asChild leftIcon={icon} size="sm" tone="neutral">
            <Link search to={back.to} onClick={back.onClick}>
                {t('common.back')}
            </Link>
        </LinkButton>
    );
};

export const Screen: React.FC<ScreenProps> = ({ back, tile, title, description, action, footnote, centered, inlineHeader, hideHeader, fill, children }) => {
    const scrollRef = useRef<HTMLDivElement>(null);
    const overflows = useOverflows(scrollRef);

    return (
        <div className="relative flex flex-col flex-1 min-h-0">
            {!hideHeader && <ScreenHeader back={back} overlay={centered} />}
            <div ref={scrollRef} className={cn('flex-1 min-h-0', fill ? 'flex flex-col' : 'overflow-y-auto')}>
                <div className={cn('flex flex-col gap-6 px-11', fill ? 'flex-1 min-h-0' : 'min-h-full', centered ? 'justify-center py-11' : 'py-6')}>
                    <div className={cn('flex items-center', inlineHeader ? 'flex-row gap-2' : 'flex-col gap-6')}>
                        {tile}
                        <div className={cn('flex flex-col w-full min-w-0 break-words', inlineHeader ? 'gap-1 text-left' : 'gap-2 text-center')}>
                            <h1 className="line-clamp-2 text-ds-xl font-ds-medium leading-ds-tight tracking-ds-tight text-text-strong" id="connect-ui-title">
                                {title}
                            </h1>
                            {description && <div className="text-ds-sm leading-ds-normal text-text-secondary">{description}</div>}
                        </div>
                    </div>
                    {children}
                </div>
            </div>
            {(action || footnote) && (
                // A footnote takes the bottom padding, so the main button stays at the same height on every screen.
                <div className={cn('flex flex-col gap-3 px-11 shrink-0', footnote ? 'pb-3.5' : 'pb-11', overflows ? 'pt-6' : 'pt-0')}>
                    {action}
                    {footnote}
                </div>
            )}
        </div>
    );
};

function useOverflows(ref: React.RefObject<HTMLElement | null>): boolean {
    const [overflows, setOverflows] = useState(false);

    useEffect(() => {
        const el = ref.current;
        if (!el) {
            return;
        }
        const update = () => setOverflows(el.scrollHeight > el.clientHeight);
        const observer = new ResizeObserver(update);
        observer.observe(el);
        for (const child of Array.from(el.children)) {
            observer.observe(child);
        }
        update();
        return () => observer.disconnect();
    }, [ref]);

    return overflows;
}
