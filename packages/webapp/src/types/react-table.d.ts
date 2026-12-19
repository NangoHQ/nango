import '@tanstack/react-table';

import type { RowData } from '@tanstack/react-table';

declare module '@tanstack/react-table' {
    interface ColumnMeta<TData extends RowData, TValue> {
        canGrow?: boolean;
        widthPercentage?: number;
        cellTitle?: (row: TData) => string | undefined;
    }
}
