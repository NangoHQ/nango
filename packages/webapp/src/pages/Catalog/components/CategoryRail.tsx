import { CountBadge } from '@/components/ui/CountBadge';
import { SecondaryNav, SecondaryNavFilter, SecondaryNavFilterItem, SecondaryNavGroupLabel } from '@/layout/SecondaryNav';
import { cn } from '@/utils/utils';

import type { CategoryOption } from '../catalog.utils';

// Not a valid category slug, so it can't collide with a real category.
const ALL_APIS = '';

interface CategoryRailProps {
    categories: CategoryOption[];
    totalCount: number | undefined;
    selected: string | null;
    onSelect: (category: string | null) => void;
}

export const CategoryRail: React.FC<CategoryRailProps> = ({ categories, totalCount, selected, onSelect }) => {
    const value = selected ?? ALL_APIS;

    return (
        <SecondaryNav label="Categories">
            <SecondaryNavFilter label="Category" value={value} onValueChange={(next) => onSelect(next === ALL_APIS ? null : next)}>
                <div className="border-b-ds-hairline border-border-default pb-3">
                    <RailItem value={ALL_APIS} label="All APIs" count={totalCount} isSelected={value === ALL_APIS} />
                </div>
                <SecondaryNavGroupLabel>Categories</SecondaryNavGroupLabel>
                {categories.map((category) => (
                    <RailItem key={category.slug} value={category.slug} label={category.label} count={category.count} isSelected={value === category.slug} />
                ))}
            </SecondaryNavFilter>
        </SecondaryNav>
    );
};

const RailItem: React.FC<{ value: string; label: string; count: number | undefined; isSelected: boolean }> = ({ value, label, count, isSelected }) => (
    <SecondaryNavFilterItem
        value={value}
        isSelected={isSelected}
        trailing={
            count === undefined ? undefined : (
                <span className={cn(isSelected ? 'block' : 'hidden group-hover:block')}>
                    <CountBadge count={count} tone="panel" />
                </span>
            )
        }
    >
        {label}
    </SecondaryNavFilterItem>
);
