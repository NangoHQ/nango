import { BookOpen, MessagesSquare } from 'lucide-react';

import { Button } from '@nangohq/design-system';

import { LogoFull } from '@/assets/LogoFull';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { useViewport } from '@/hooks/useViewport';

interface AuthLayoutProps {
    children: React.ReactNode;
    /** Content of the popover the top bar's Support button opens. */
    support: React.ReactNode;
}

// Radix focuses the first control on open, which opens a copy button's tooltip over the popover.
// Focusing the panel instead keeps keyboard users one Tab away from that control.
function focusPopoverPanel(event: Event) {
    event.preventDefault();
    if (event.currentTarget instanceof HTMLElement) {
        event.currentTarget.focus();
    }
}

export function AuthLayout({ children, support }: AuthLayoutProps) {
    useViewport('device');

    return (
        <div className="flex min-h-full w-full flex-col bg-surface-canvas">
            <header className="flex h-14 shrink-0 items-center justify-between border-b-[0.5px] border-border-default px-6">
                <a href="https://nango.dev" aria-label="Nango">
                    <LogoFull className="h-5.5 text-text-strong" />
                </a>
                <nav className="flex items-center gap-1">
                    <Button variant="ghost" asChild>
                        <a href="https://nango.dev/docs" target="_blank" rel="noreferrer">
                            <BookOpen />
                            Docs
                        </a>
                    </Button>
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button variant="ghost">
                                <MessagesSquare />
                                Support
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent
                            align="end"
                            onOpenAutoFocus={focusPopoverPanel}
                            className="flex w-80 flex-col gap-3 rounded-ds-sm border-ds-1 border-border-default bg-surface-overlay p-3 shadow-md"
                        >
                            {support}
                        </PopoverContent>
                    </Popover>
                </nav>
            </header>
            <main className="flex flex-1 flex-col items-center justify-center px-6 pt-10 pb-24">{children}</main>
        </div>
    );
}
