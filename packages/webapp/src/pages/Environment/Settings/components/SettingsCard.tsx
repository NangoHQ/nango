import { ArrowUpRight } from 'lucide-react';

import { Button, Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@nangohq/design-system';

import { ButtonLink } from '@/components/ui/ButtonLink';
import { Skeleton } from '@/components/ui/Skeleton';
import { SELF_HOSTED_UPGRADE_URL } from '@/hooks/usePlan';
import { globalEnv } from '@/utils/env';
import { cn } from '@/utils/utils';

import type { CardProps } from '@nangohq/design-system';
import type { ReactNode } from 'react';

interface SettingsCardProps {
    title?: ReactNode;
    action?: ReactNode;
    children: ReactNode;
    dirty?: boolean;
    invalid?: boolean;
    saving?: boolean;
    canEdit?: boolean;
    onSave?: () => void | Promise<void>;
    onDiscard?: () => void;
    footer?: ReactNode;
    variant?: CardProps['variant'];
}

export const SettingsCard: React.FC<SettingsCardProps> = ({
    title,
    action,
    children,
    dirty = false,
    invalid = false,
    saving = false,
    canEdit = true,
    onSave,
    onDiscard,
    footer,
    variant
}) => {
    const showSaveFooter = dirty && canEdit && !!onSave;

    return (
        <Card variant={variant}>
            {title && (
                <CardHeader>
                    <CardTitle>
                        <h2 className="type-text-medium-md">{title}</h2>
                    </CardTitle>
                    {action && <CardAction>{action}</CardAction>}
                </CardHeader>
            )}
            <CardContent>
                <div className={cn('flex flex-col gap-5', !title && 'pt-4')}>{children}</div>
            </CardContent>
            {showSaveFooter && (
                <CardFooter>
                    <div className="flex w-full items-center justify-between gap-3">
                        <span className="type-text-regular-xs text-status-warning-text" aria-live="polite">
                            Unsaved changes
                        </span>
                        <div className="flex items-center gap-2">
                            {onDiscard && (
                                <Button variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>
                                    Discard
                                </Button>
                            )}
                            <Button variant="primary" size="sm" onClick={() => void onSave()} disabled={invalid} loading={saving}>
                                Save
                            </Button>
                        </div>
                    </div>
                </CardFooter>
            )}
            {!showSaveFooter && footer && (
                <CardFooter>
                    <div className="flex w-full flex-wrap items-center justify-between gap-2">{footer}</div>
                </CardFooter>
            )}
        </Card>
    );
};

export const SettingsDocsLink: React.FC<{ href: string; children: ReactNode }> = ({ href, children }) => (
    <Button variant="ghost" size="sm" asChild>
        <a href={href} target="_blank" rel="noopener noreferrer">
            {children}
            <ArrowUpRight />
        </a>
    </Button>
);

export const UpgradeFooter: React.FC<{ children: ReactNode }> = ({ children }) => (
    <>
        <span className="type-text-regular-sm text-text-secondary">{children}</span>
        {globalEnv.isHosted ? (
            <Button variant="outline" size="sm" asChild>
                <a href={SELF_HOSTED_UPGRADE_URL} target="_blank" rel="noopener noreferrer">
                    Contact us
                    <ArrowUpRight />
                </a>
            </Button>
        ) : (
            <ButtonLink to="/team/billing#plans" variant="outline" size="sm">
                Get the Growth add-on
            </ButtonLink>
        )}
    </>
);

export type SkeletonRow = 'input' | 'switch' | 'button' | 'field';

const SkeletonRowShape: React.FC<{ row: SkeletonRow }> = ({ row }) => {
    if (row === 'field') {
        return <Skeleton className="h-8 w-full" />;
    }
    return (
        <div className="grid grid-cols-1 items-center gap-x-8 gap-y-2 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
            <div className="flex flex-col gap-1.5">
                <Skeleton className="h-3 w-28" />
                {row === 'switch' && <Skeleton className="h-2.5 w-40" />}
            </div>
            {row === 'input' && <Skeleton className="h-8 w-full" />}
            {row === 'switch' && <Skeleton className="h-4.5 w-8" />}
            {row === 'button' && <Skeleton className="h-8 w-20" />}
        </div>
    );
};

export const SettingsCardSkeleton: React.FC<{ rows?: SkeletonRow[] }> = ({ rows = ['input', 'input', 'input'] }) => (
    <Card role="status" aria-busy="true" aria-label="Loading">
        <CardHeader>
            <Skeleton className="h-3.5 w-30" />
        </CardHeader>
        <CardContent>
            <div className="flex flex-col gap-5">
                {rows.map((row, i) => (
                    <SkeletonRowShape key={i} row={row} />
                ))}
            </div>
        </CardContent>
    </Card>
);

export const SettingsSkeleton: React.FC<{ cards?: SkeletonRow[][] }> = ({ cards = [['input', 'input', 'input']] }) => (
    <div className="flex flex-col gap-5">
        {cards.map((rows, i) => (
            <SettingsCardSkeleton key={i} rows={rows} />
        ))}
    </div>
);

interface SettingsRowProps {
    label: ReactNode;
    description?: ReactNode;
    htmlFor?: string;
    layout?: 'inline' | 'stacked';
    children: ReactNode;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({ label, description, htmlFor, layout = 'inline', children }) => {
    if (layout === 'stacked') {
        const stackedLabel = <span className="type-text-medium-sm text-text-default">{label}</span>;
        return (
            <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline gap-1">
                    {htmlFor ? <label htmlFor={htmlFor}>{stackedLabel}</label> : stackedLabel}
                    {description && <span className="type-text-regular-xs text-text-secondary">{description}</span>}
                </div>
                <div className="flex min-w-0 flex-col gap-2">{children}</div>
            </div>
        );
    }
    const labelNode = <span className="block type-text-medium-sm text-text-default">{label}</span>;
    return (
        <div className="grid grid-cols-1 gap-x-8 gap-y-2 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)] items-start">
            <div className="md:pt-1.5">
                {htmlFor ? <label htmlFor={htmlFor}>{labelNode}</label> : labelNode}
                {description && <span className="mt-0.5 block type-text-regular-xs text-text-secondary">{description}</span>}
            </div>
            <div className="flex min-w-0 flex-col gap-2">{children}</div>
        </div>
    );
};
