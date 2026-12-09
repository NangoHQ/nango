import { useState } from 'react';

import { FilterNavMenu, FilterTrigger } from '@nangohq/design-system';

import { usePrefetchSearchFilters } from '../../../hooks/useLogs';
import { useStore } from '../../../store';
import { RemoteFilterMenu } from './RemoteFilterMenu';

import type { SearchFiltersCategory } from '@nangohq/types';

export interface MoreFilter {
    key: string;
    label: string;
    category: SearchFiltersCategory;
    selected: string[];
    onChange: (selected: string[]) => void;
}

export const MoreFilters: React.FC<{ filters: MoreFilter[] }> = ({ filters }) => {
    const prefetch = usePrefetchSearchFilters(useStore((state) => state.env));
    const [open, setOpen] = useState(false);
    const setCount = filters.filter((filter) => filter.selected.length > 0).length;

    return (
        <FilterNavMenu
            trigger={<FilterTrigger label="More filters" count={setCount} selectedLabel={filters.find((filter) => filter.selected.length > 0)?.label} />}
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (next) {
                    filters.forEach((filter) => prefetch(filter.category));
                }
            }}
            items={filters.map((filter) => ({ value: filter.key, label: filter.label, selectedCount: filter.selected.length }))}
            renderPane={(key, paneProps) => {
                const filter = filters.find((f) => f.key === key);
                if (!filter) {
                    return null;
                }
                return (
                    <RemoteFilterMenu {...paneProps} label={filter.label} category={filter.category} selected={filter.selected} onChange={filter.onChange} />
                );
            }}
        />
    );
};
