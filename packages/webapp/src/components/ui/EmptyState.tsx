import { cn } from '@/utils/utils';

interface EmptyStateProps {
    icon: React.ReactNode;
    title: React.ReactNode;
    description?: React.ReactNode;
    detail?: React.ReactNode;
    actions?: React.ReactNode;
    className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, detail, actions, className }) => {
    return (
        <div className={cn('flex flex-col items-center gap-2 px-6 py-24 text-center', className)}>
            <div className="pb-1.5">
                <div className="flex size-10 items-center justify-center rounded-md border border-border-default bg-surface-panel text-icon-secondary [&_svg]:size-[18px]">
                    {icon}
                </div>
            </div>
            <h3 className="type-text-medium-md text-text-strong">{title}</h3>
            {description && <p className="max-w-110 type-text-regular-sm text-text-secondary">{description}</p>}
            {detail}
            {actions && <div className="flex items-center gap-2 pt-2.5">{actions}</div>}
        </div>
    );
};
