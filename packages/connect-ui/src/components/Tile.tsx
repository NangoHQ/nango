import { ArrowRightLeft, Check, TriangleAlert, X } from 'lucide-react';

import { cn } from '@/lib/utils';

import type { LucideIcon } from 'lucide-react';

export type TileStatus = 'connecting' | 'success' | 'error' | 'warning';

const badges: Record<TileStatus, { icon: LucideIcon; className: string }> = {
    connecting: { icon: ArrowRightLeft, className: 'bg-status-info-bg border-status-info-border text-status-info-icon' },
    success: { icon: Check, className: 'bg-status-success-bg border-status-success-border text-status-success-icon' },
    error: { icon: X, className: 'bg-status-danger-bg border-status-danger-border text-status-danger-icon' },
    warning: { icon: TriangleAlert, className: 'bg-status-warning-bg border-status-warning-border text-status-warning-icon' }
};

export const IntegrationTile: React.FC<{ logo: string; name: string; status?: TileStatus }> = ({ logo, name, status }) => {
    const badge = status ? badges[status] : undefined;

    return (
        <div className={cn('relative shrink-0', badge && 'w-16 h-[62px]')}>
            {/* White in dark mode too: provider logos only come in a light-background version until NAN-8727. */}
            <div className="size-14 flex items-center justify-center rounded-ds-sm border-ds-hairline border-border-default bg-white p-1">
                <img alt={`${name} logo`} className="size-full object-contain" src={logo} />
            </div>
            {badge && (
                <div
                    // Not cn(): tailwind-merge reads border-ds-hairline as a border colour and drops it next to the status colour.
                    className={`absolute left-[38px] top-9 size-[26px] flex items-center justify-center rounded-ds-full border-ds-hairline ${badge.className}`}
                    data-status={status}
                >
                    <badge.icon aria-hidden="true" className="size-3" />
                </div>
            )}
        </div>
    );
};

export const IconTile: React.FC<{ icon: LucideIcon }> = ({ icon: Icon }) => {
    return (
        <div className="size-14 shrink-0 flex items-center justify-center rounded-ds-sm border border-border-default">
            <Icon absoluteStrokeWidth aria-hidden="true" className="size-7 text-icon-secondary" strokeWidth={1.3} />
        </div>
    );
};
