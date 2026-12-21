import * as React from 'react';
import { Link } from 'react-router-dom';

import { tableRowLinkCellClassName } from '@nangohq/design-system';

import { cn } from '@/utils/utils';

function Table({ className, ...props }: React.ComponentProps<'table'>) {
    return (
        <div data-slot="table-container" className="relative w-full overflow-x-auto border border-border-muted rounded">
            <table data-slot="table" className={cn('w-full caption-bottom text-sm text-text-strong', className)} {...props} />
        </div>
    );
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
    return <thead data-slot="table-header" className={cn('[&_tr]:border-b [&_tr]:border-border-muted bg-surface-canvas', className)} {...props} />;
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
    return <tbody data-slot="table-body" className={cn('[&_tr:last-child]:border-0', className)} {...props} />;
}

function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
    return <tfoot data-slot="table-footer" className={cn('bg-surface-canvas border-t font-medium [&>tr]:last:border-b-0', className)} {...props} />;
}

const RowHrefContext = React.createContext<string | undefined>(undefined);

function TableRow({ className, href, ...props }: React.ComponentProps<'tr'> & { href?: string }) {
    return (
        <RowHrefContext.Provider value={href}>
            <tr
                data-slot="table-row"
                className={cn(
                    'px-6 h-11 hover:bg-state-selected-muted [thead_&]:hover:bg-transparent data-[state=selected]:bg-state-selected border-b border-border-muted transition-colors',
                    className
                )}
                {...props}
            />
        </RowHrefContext.Provider>
    );
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
    return (
        <th
            data-slot="table-head"
            className={cn(
                'px-6 h-11 text-left align-middle text-body-small-semi whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]',
                className
            )}
            {...props}
        />
    );
}

interface TableCellProps extends React.ComponentProps<'td'> {
    /** In a row with `href`, makes this cell's link the row's one real link, named for assistive tech. Set it on exactly one cell. */
    rowLinkLabel?: string;
}

function TableCell({ className, rowLinkLabel, children, ...props }: TableCellProps) {
    const href = React.useContext(RowHrefContext);
    return (
        <td
            data-slot="table-cell"
            className={cn(
                'px-6 py-2 align-middle text-body-small-regular whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]',
                href !== undefined && tableRowLinkCellClassName,
                className
            )}
            {...props}
        >
            {href !== undefined &&
                (rowLinkLabel !== undefined ? (
                    <Link to={href} aria-label={rowLinkLabel} data-slot="table-row-link" className="absolute inset-0 focus-inset" />
                ) : (
                    <Link to={href} tabIndex={-1} aria-hidden data-slot="table-row-link" className="absolute inset-0" />
                ))}
            {children}
        </td>
    );
}

function TableCaption({ className, ...props }: React.ComponentProps<'caption'>) {
    return <caption data-slot="table-caption" className={cn('text-text-muted mt-4 text-s', className)} {...props} />;
}

export { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow };
