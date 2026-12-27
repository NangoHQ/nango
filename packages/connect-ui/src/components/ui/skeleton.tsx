import { cn } from '@/lib/utils';

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    return <div className={cn('animate-pulse rounded-ds-sm bg-surface-panel-inset', className)} {...props} />;
}

export { Skeleton };
