import { useI18n } from '@/lib/i18n';
import { ScreenHeader } from './Screen';
import { Skeleton } from './ui/skeleton';

export const LoadingView: React.FC = () => {
    const { t } = useI18n();

    return (
        <div aria-label={t('common.loading')} className="flex flex-col flex-1 min-h-0" role="status">
            <ScreenHeader />
            <div className="flex flex-col gap-8 p-11 overflow-hidden">
                <div className="flex flex-col items-center gap-5">
                    <Skeleton className="size-14" />
                    <Skeleton className="h-4 w-[150px]" />
                    <Skeleton className="h-4 w-full" />
                </div>
                <div className="flex flex-col gap-3">
                    <Skeleton className="h-[62px] w-full rounded-ds-xs shadow-container-panel" />
                    <Skeleton className="h-[62px] w-full rounded-ds-xs shadow-container-panel" />
                    <Skeleton className="h-[62px] w-full rounded-ds-xs shadow-container-panel" />
                    <Skeleton className="h-[62px] w-full rounded-ds-xs shadow-container-panel" />
                </div>
            </div>
        </div>
    );
};
