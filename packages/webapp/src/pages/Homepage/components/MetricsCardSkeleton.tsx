import { Skeleton } from '@/components/ui/Skeleton';

export const MetricsCardSkeleton: React.FC = () => {
    return (
        <div className="flex flex-col rounded-ds-sm border border-border-muted bg-surface-panel" aria-hidden>
            <div className="flex flex-col gap-2 border-b border-border-muted px-6 py-4.5">
                <Skeleton className="h-3.5 w-35" />
                <Skeleton className="h-3 w-24" />
            </div>
            <div className="px-6 pb-5 pt-4">
                <Skeleton className="h-49 w-full" />
            </div>
        </div>
    );
};
