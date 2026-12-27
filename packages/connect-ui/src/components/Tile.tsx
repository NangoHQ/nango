import { ArrowRightLeft, Check, TriangleAlert, X } from 'lucide-react';

import { cn } from '@/lib/utils';

import type { LucideIcon } from 'lucide-react';

export type TileStatus = 'connecting' | 'success' | 'error' | 'warning';

const solidIcon = 'size-3.5 text-icon-inverse';
const badges: Record<TileStatus, { icon: LucideIcon; className: string; iconClassName: string; strokeWidth: number }> = {
    connecting: {
        icon: ArrowRightLeft,
        className: 'bg-surface-overlay border border-border-default',
        iconClassName: 'size-3 text-icon-secondary',
        strokeWidth: 1.5
    },
    success: { icon: Check, className: 'bg-status-success-icon', iconClassName: solidIcon, strokeWidth: 2 },
    error: { icon: X, className: 'bg-status-danger-icon', iconClassName: solidIcon, strokeWidth: 2 },
    warning: { icon: TriangleAlert, className: 'bg-status-warning-icon', iconClassName: solidIcon, strokeWidth: 2 }
};

export const IntegrationTile: React.FC<{ logo: string; name: string; status?: TileStatus }> = ({ logo, name, status }) => {
    const badge = status ? badges[status] : undefined;

    return (
        <div className={cn('relative shrink-0', badge && 'size-[62px]')}>
            {/* White in dark mode too: provider logos only come in a light-background version until NAN-8727. */}
            <div className="size-14 flex items-center justify-center rounded-ds-sm border-ds-hairline border-border-default bg-white p-1">
                <img alt={`${name} logo`} className="size-full object-contain" src={logo} />
            </div>
            {badge && (
                <div className={cn('absolute left-10 top-10 size-[22px] flex items-center justify-center rounded-ds-sm', badge.className)} data-status={status}>
                    <badge.icon absoluteStrokeWidth aria-hidden="true" className={badge.iconClassName} strokeWidth={badge.strokeWidth} />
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
