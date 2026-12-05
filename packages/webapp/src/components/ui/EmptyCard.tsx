import { cn } from '@/utils/utils';

export const EmptyCard: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => {
    return (
        <div
            className={cn(
                'flex flex-col items-center justify-center gap-5 px-6 py-12 bg-surface-panel rounded-ds-md border-ds-hairline border-border-default',
                className
            )}
        >
            {children}
        </div>
    );
};
