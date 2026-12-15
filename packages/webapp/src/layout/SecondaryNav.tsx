import { Radio, RadioGroup } from '@base-ui/react';
import { Link } from 'react-router-dom';

import { cn } from '@/utils/utils';

interface SecondaryNavProps {
    label: string;
    children: React.ReactNode;
}

/** Pass it to `DashboardLayout`'s `secondaryNav`: rendered inside the page content, it would scroll away with it. */
export const SecondaryNav: React.FC<SecondaryNavProps> = ({ label, children }) => (
    <nav
        aria-label={label}
        className="flex w-55 shrink-0 flex-col gap-0.5 overflow-y-auto border-r-ds-hairline border-border-default bg-surface-page px-3 py-4"
    >
        {children}
    </nav>
);

export const SecondaryNavGroupLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <span className="px-2 pt-5 pb-1 type-label-xs first:pt-3 uppercase text-text-muted">{children}</span>
);

const itemClasses = (isSelected: boolean) =>
    cn(
        'group flex h-7 w-full shrink-0 cursor-pointer items-center justify-between gap-2 rounded-ds-md px-2 text-left type-text-regular-sm transition-colors focus-default',
        isSelected ? 'bg-state-selected font-ds-medium text-text-strong' : 'text-text-secondary hover:bg-state-hover hover:text-text-default'
    );

interface SecondaryNavItemProps {
    to: string;
    isSelected: boolean;
    trailing?: React.ReactNode;
    children: React.ReactNode;
}

export const SecondaryNavItem: React.FC<SecondaryNavItemProps> = ({ to, isSelected, trailing, children }) => (
    <Link to={to} aria-current={isSelected ? 'page' : undefined} className={itemClasses(isSelected)}>
        <span className="truncate">{children}</span>
        {trailing}
    </Link>
);

interface SecondaryNavFilterProps {
    label: string;
    value: string;
    onValueChange: (value: string) => void;
    children: React.ReactNode;
}

export const SecondaryNavFilter: React.FC<SecondaryNavFilterProps> = ({ label, value, onValueChange, children }) => (
    <RadioGroup aria-label={label} value={value} onValueChange={(next) => onValueChange(next as string)} className="flex flex-col gap-0.5">
        {children}
    </RadioGroup>
);

interface SecondaryNavFilterItemProps {
    value: string;
    isSelected: boolean;
    trailing?: React.ReactNode;
    children: React.ReactNode;
}

export const SecondaryNavFilterItem: React.FC<SecondaryNavFilterItemProps> = ({ value, isSelected, trailing, children }) => (
    <Radio.Root value={value} className={itemClasses(isSelected)}>
        <span className="truncate">{children}</span>
        {trailing}
    </Radio.Root>
);
