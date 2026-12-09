import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { ExternalLink, PauseCircle, Search, ShieldAlert, TriangleAlert } from 'lucide-react';
import { parseAsArrayOf, parseAsString, useQueryState } from 'nuqs';
import { useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useNavigate } from 'react-router-dom';
import { useDebounce } from 'react-use';

import { Button, CopyButton, FilterMenu, FilterTrigger, InputGroup, InputGroupAddon, InputGroupInput, LinkButton, toggled } from '@nangohq/design-system';

import { ErrorPageComponent } from '@/components/patterns/ErrorComponent';
import { IntegrationLogo } from '@/components/patterns/IntegrationLogo';
import { PermissionGate } from '@/components/patterns/PermissionGate';
import { Avatar } from '@/components/ui/Avatar';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusWithIcon } from '@/components/ui/StatusWithIcon';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { useConnections } from '@/hooks/useConnections';
import { useListIntegrations } from '@/hooks/useIntegration';
import { usePermissions } from '@/hooks/usePermissions';
import { useSearchQueryState } from '@/hooks/useSearchQueryState';
import DashboardLayout from '@/layout/DashboardLayout';
import { useStore } from '@/store';
import { getConnectionDisplayName, getEndUserEmail } from '@/utils/endUser';
import { formatDateToInternationalFormat } from '@/utils/utils';
import { ConnectionCount } from './components/ConnectionCount';

import type { FilterCheckState, FilterMenuOption } from '@nangohq/design-system';
import type { ApiConnectionSimple, ApiIntegrationList } from '@nangohq/types';
import type { ColumnDef } from '@tanstack/react-table';

type ConnectionRow = ApiConnectionSimple & { integration?: ApiIntegrationList };

type StatusFilterValue = 'ok' | 'error' | 'auth_error' | 'sync_error' | 'paused';
const validStatusFilterValues = new Set<string>(['ok', 'error', 'auth_error', 'sync_error', 'paused']);

const statusOptions: FilterMenuOption[] = [
    { label: 'OK', value: 'ok' },
    {
        label: 'Error',
        value: 'error',
        children: [
            { label: 'Auth error', value: 'auth_error' },
            { label: 'Sync error', value: 'sync_error' }
        ]
    },
    { label: 'Paused syncs', value: 'paused' }
];

function statusCheckState(selected: StatusFilterValue[], value: string): FilterCheckState {
    const group = statusOptions.find((option) => option.value === value && option.children);
    if (group?.children) {
        const picked = group.children.filter((child) => selected.includes(child.value as StatusFilterValue)).length;
        if (picked === group.children.length && selected.includes(value as StatusFilterValue)) {
            return 'checked';
        }
        return picked > 0 || selected.includes(value as StatusFilterValue) ? 'indeterminate' : 'unchecked';
    }
    return selected.includes(value as StatusFilterValue) ? 'checked' : 'unchecked';
}

// A full group also stores its own value: `error` matches every error type, not only its children.
function toggleStatus(selected: StatusFilterValue[], value: StatusFilterValue): StatusFilterValue[] {
    const group = statusOptions.find((option) => option.value === value && option.children);
    if (group?.children) {
        const childValues = group.children.map((child) => child.value as StatusFilterValue);
        if (statusCheckState(selected, value) === 'checked') {
            return selected.filter((s) => s !== value && !childValues.includes(s));
        }
        return Array.from(new Set([...selected, value, ...childValues]));
    }
    const parent = statusOptions.find((option) => option.children?.some((child) => child.value === value));
    if (!parent?.children) {
        return toggled(selected, value);
    }
    if (selected.includes(value)) {
        return selected.filter((s) => s !== value && s !== parent.value);
    }
    const next = [...selected, value];
    const siblings = parent.children.map((child) => child.value as StatusFilterValue);
    return siblings.every((sibling) => next.includes(sibling)) ? [...next, parent.value as StatusFilterValue] : next;
}

// Groups count once in the trigger, not once per stored value.
function statusSummary(selected: StatusFilterValue[]): StatusFilterValue[] {
    return selected.filter((value) => {
        const parent = statusOptions.find((option) => option.children?.some((child) => child.value === value));
        return !parent || !selected.includes(parent.value as StatusFilterValue);
    });
}

function statusLabel(value: string): string | undefined {
    for (const option of statusOptions) {
        if (option.value === value) return option.label;
        const child = option.children?.find((c) => c.value === value);
        if (child) return child.label;
    }
    return undefined;
}

const parseIntegrations = parseAsArrayOf(parseAsString, ',').withDefault([]);
const parseStatusFilters = parseAsArrayOf(parseAsString, ',').withDefault([]);

const columns: ColumnDef<ConnectionRow>[] = [
    {
        accessorKey: 'id',
        header: 'Customer',
        size: 115,
        cell: ({ row }) => {
            const data = row.original;

            const displayName = getConnectionDisplayName({ endUser: data.endUser, connectionId: data.connection_id, connectionTags: data.tags });
            const email = getEndUserEmail(data.endUser, data.tags);

            return (
                <div className="flex gap-2.5 items-center min-w-0">
                    <Avatar name={displayName} />
                    <div className="flex flex-col min-w-0 flex-1">
                        <span className="text-body-small-semi text-text-strong truncate">{displayName}</span>
                        <span className="text-body-small-regular text-text-muted truncate">{email ?? ''}</span>
                    </div>
                </div>
            );
        }
    },
    {
        accessorKey: 'provider',
        header: 'Integration',
        size: 100,
        cell: ({ row }) => {
            const { provider, integration } = row.original;

            return (
                <div className="flex gap-1.5 items-center">
                    <IntegrationLogo provider={provider} className="size-8 bg-transparent" />
                    <span className="text-body-small-semi text-text-strong">{integration?.unique_key ?? provider}</span>
                </div>
            );
        }
    },
    {
        accessorKey: 'connection_id',
        header: 'Connection ID',
        size: 130,
        cell: ({ row }) => {
            const { connection_id } = row.original;

            return (
                <div className="flex gap-1.5 items-center min-w-0">
                    <span className="text-body-extra-small-medium text-text-secondary truncate flex-1 min-w-0">{connection_id}</span>
                    <CopyButton value={connection_id} label="Copy connection ID" size="sm" inline />
                </div>
            );
        }
    },
    {
        accessorKey: 'created_at',
        header: 'Created on',
        size: 80,
        cell: ({ row }) => {
            const { created_at } = row.original;

            return (
                <time dateTime={created_at} title={created_at} className="text-code-body-small-regular text-text-muted">
                    {formatDateToInternationalFormat(created_at)}
                </time>
            );
        }
    },
    {
        accessorKey: 'status',
        header: '',
        size: 25,
        cell: ({ row }) => {
            const { errors, pausedSyncs } = row.original;
            const hasPausedSyncs = pausedSyncs.length > 0;
            const errorCounts = errors.reduce(
                (acc, error) => {
                    if (error.type === 'auth') {
                        acc.auth += 1;
                    } else if (error.type === 'sync') {
                        acc.sync += 1;
                    }
                    return acc;
                },
                { auth: 0, sync: 0 }
            );

            return (
                <div className="flex gap-1 items-center">
                    {errorCounts.auth > 0 && (
                        <StatusWithIcon tooltipContent="Expired credentials" variant="warning">
                            <ShieldAlert />
                        </StatusWithIcon>
                    )}
                    {errorCounts.sync > 0 && (
                        <StatusWithIcon tooltipContent="Failed syncs" variant="warning">
                            <TriangleAlert />
                        </StatusWithIcon>
                    )}
                    {hasPausedSyncs && (
                        <StatusWithIcon tooltipContent="Paused syncs" variant="neutral">
                            <PauseCircle />
                        </StatusWithIcon>
                    )}
                </div>
            );
        }
    }
];

export const ConnectionList = () => {
    const env = useStore((state) => state.env);

    const { can } = usePermissions();
    // Connections are created through a connect session, which requires `connections:update`.
    const canCreateTestConnection = can('environment:connections:update');

    const navigate = useNavigate();

    const [search, setSearch] = useSearchQueryState();
    const [debouncedSearch, setDebouncedSearch] = useState<string>('');
    const [selectedIntegrations, setSelectedIntegrations] = useQueryState('integrations', parseIntegrations);
    const [rawStatusFilters, setSelectedStatusFilters] = useQueryState('status', parseStatusFilters);
    const selectedStatusFilters = useMemo(
        () => (rawStatusFilters ?? []).filter((s): s is StatusFilterValue => validStatusFilterValues.has(s)),
        [rawStatusFilters]
    );

    const [openFilter, setOpenFilter] = useState<'integration' | 'status' | null>(null);
    const filterProps = (key: 'integration' | 'status') => ({
        open: openFilter === key,
        onOpenChange: (open: boolean) => setOpenFilter(open ? key : null)
    });

    useDebounce(() => setDebouncedSearch(search || ''), 300, [search]);

    const { data: listIntegrationData, isLoading: integrationsLoading } = useListIntegrations(env);

    const withError = useMemo(() => {
        if (selectedStatusFilters.length === 0) return undefined;
        const hasOk = selectedStatusFilters.includes('ok');
        const hasErrorFilter = selectedStatusFilters.some((s) => s === 'error' || s === 'auth_error' || s === 'sync_error');
        const hasPausedFilter = selectedStatusFilters.includes('paused');
        if (hasOk && !hasErrorFilter && !hasPausedFilter) return false;
        if (!hasOk && hasErrorFilter && !hasPausedFilter) return true;
        return undefined;
    }, [selectedStatusFilters]);

    const integrationIds = useMemo(() => {
        if (!selectedIntegrations || selectedIntegrations.length === 0) return undefined;
        return selectedIntegrations;
    }, [selectedIntegrations]);

    const {
        data: connectionsData,
        isLoading: loading,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        error: connectionsError
    } = useConnections({
        env,
        search: debouncedSearch,
        integrationIds,
        withError
    });

    const connectionsWithIntegrations = useMemo(() => {
        const connections = connectionsData?.pages.flatMap((page) => page.data) || [];

        return connections.map((connection) => ({
            ...connection,
            integration: listIntegrationData?.data?.find((integration) => integration.id === connection.config_id)
        }));
    }, [connectionsData, listIntegrationData?.data]);

    const displayedConnections = useMemo(() => {
        if (selectedStatusFilters.length === 0) return connectionsWithIntegrations;
        return connectionsWithIntegrations.filter((conn) =>
            selectedStatusFilters.some((filter) => {
                switch (filter) {
                    case 'ok':
                        return conn.errors.length === 0;
                    case 'error':
                        return conn.errors.length > 0;
                    case 'auth_error':
                        return conn.errors.some((e) => e.type === 'auth');
                    case 'sync_error':
                        return conn.errors.some((e) => e.type === 'sync');
                    case 'paused':
                        return conn.pausedSyncs.length > 0;
                }
            })
        );
    }, [connectionsWithIntegrations, selectedStatusFilters]);

    useEffect(() => {
        if (selectedStatusFilters.length > 0 && displayedConnections.length === 0 && hasNextPage && !isFetchingNextPage) {
            void fetchNextPage();
        }
    }, [displayedConnections.length, selectedStatusFilters.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

    const hasFiltered = debouncedSearch || (selectedIntegrations && selectedIntegrations.length > 0) || selectedStatusFilters.length > 0;

    const connectionCount = displayedConnections.length;
    const hasConnections = connectionCount > 0;
    const showEmptyStateNoFilters = !loading && connectionCount === 0 && !hasFiltered;
    const showEmptyStateWithFilters = !loading && !isFetchingNextPage && connectionCount === 0 && hasFiltered && !hasNextPage;
    const coreRowModel = useMemo(() => getCoreRowModel(), []);
    const table = useReactTable({
        data: displayedConnections,
        columns,
        getCoreRowModel: coreRowModel
    });

    const integrationsOptions = useMemo(() => {
        const list = listIntegrationData?.data;
        if (!list) {
            return [];
        }
        return list.map((integration) => ({
            label: integration.display_name || integration.unique_key,
            value: integration.unique_key,
            icon: <IntegrationLogo provider={integration.provider} className="size-4 rounded-none border-transparent bg-transparent p-0" />
        }));
    }, [listIntegrationData?.data]);

    if (connectionsError && !connectionsData) {
        return <ErrorPageComponent title="Connections" error={connectionsError} />;
    }

    return (
        <DashboardLayout>
            <Helmet>
                <title>Connections - Nango</title>
            </Helmet>

            <div className="flex flex-col gap-3">
                {/* Content */}
                <div className="flex flex-col gap-3">
                    {(loading || hasConnections || hasFiltered) && (
                        <>
                            {/* Filters */}
                            <div className="flex items-center gap-1.5">
                                <InputGroup className="flex-1">
                                    <InputGroupInput
                                        type="text"
                                        placeholder="Search connections"
                                        value={search || ''}
                                        onChange={(e) => setSearch(e.target.value)}
                                    />
                                    <InputGroupAddon>
                                        <Search />
                                    </InputGroupAddon>
                                </InputGroup>
                                <FilterMenu
                                    label="Integration"
                                    trigger={
                                        <FilterTrigger
                                            label="Integration"
                                            count={selectedIntegrations.length}
                                            selectedLabel={integrationsOptions.find((option) => option.value === selectedIntegrations[0])?.label}
                                        />
                                    }
                                    {...filterProps('integration')}
                                    options={integrationsOptions}
                                    loading={integrationsLoading}
                                    selected={selectedIntegrations}
                                    onToggle={(value) => void setSelectedIntegrations(toggled(selectedIntegrations, value))}
                                    onClear={() => void setSelectedIntegrations([])}
                                    searchable
                                    searchPlaceholder="Search integrations…"
                                    actions={[{ label: 'Add integration', onSelect: () => void navigate(`/${env}/catalog`) }]}
                                />
                                <FilterMenu
                                    label="Status"
                                    trigger={
                                        <FilterTrigger
                                            label="Status"
                                            count={statusSummary(selectedStatusFilters).length}
                                            selectedLabel={statusLabel(statusSummary(selectedStatusFilters)[0] ?? '')}
                                        />
                                    }
                                    {...filterProps('status')}
                                    options={statusOptions}
                                    selected={statusSummary(selectedStatusFilters)}
                                    checkState={(value) => statusCheckState(selectedStatusFilters, value)}
                                    onToggle={(value) => void setSelectedStatusFilters(toggleStatus(selectedStatusFilters, value as StatusFilterValue))}
                                    onClear={() => void setSelectedStatusFilters([])}
                                />
                                <PermissionGate condition={canCreateTestConnection}>
                                    {(allowed) => (
                                        <ButtonLink to={`/${env}/connections/create`} size="md" disabled={!allowed} className="ml-auto">
                                            Add test connection
                                        </ButtonLink>
                                    )}
                                </PermissionGate>
                            </div>

                            {/* Connection count */}
                            <div className="flex items-center justify-end">
                                <ConnectionCount />
                            </div>

                            {/* Table */}
                            <Table>
                                <TableHeader>
                                    {table.getHeaderGroups().map((headerGroup) => (
                                        <TableRow key={headerGroup.id}>
                                            {headerGroup.headers.map((header) => {
                                                return (
                                                    <TableHead
                                                        key={header.id}
                                                        style={{
                                                            maxWidth: header.getSize() !== 0 ? header.getSize() : undefined,
                                                            width: header.getSize() !== 0 ? header.getSize() : undefined
                                                        }}
                                                        className="h-11"
                                                    >
                                                        {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                                                    </TableHead>
                                                );
                                            })}
                                        </TableRow>
                                    ))}
                                </TableHeader>
                                {loading && (
                                    <TableBody>
                                        {Array.from({ length: 3 }).map((_, rowIndex) => (
                                            <TableRow key={rowIndex} className="h-16">
                                                {table.getAllColumns().map((col, colIndex) => (
                                                    <TableCell
                                                        key={colIndex}
                                                        style={{
                                                            maxWidth: col.getSize() !== 0 ? col.getSize() : undefined
                                                        }}
                                                    >
                                                        <Skeleton className="h-4" style={{ width: col.getSize() ? col.getSize() - 20 : 'auto' }} />
                                                    </TableCell>
                                                ))}
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                )}
                                {!loading && hasConnections && (
                                    <TableBody>
                                        {table.getRowModel().rows.map((row) => (
                                            <TableRow
                                                key={row.id}
                                                className="h-16 cursor-pointer"
                                                onClick={() => {
                                                    navigate(`/${env}/connections/${row.original.provider_config_key}/${row.original.connection_id}`);
                                                }}
                                            >
                                                {row.getVisibleCells().map((cell) => (
                                                    <TableCell
                                                        key={cell.id}
                                                        style={{
                                                            maxWidth: cell.column.getSize() !== 0 ? cell.column.getSize() : undefined
                                                        }}
                                                    >
                                                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                                    </TableCell>
                                                ))}
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                )}
                            </Table>

                            {showEmptyStateWithFilters && (
                                <div className="flex flex-col gap-5 p-20 items-center justify-center bg-surface-panel rounded">
                                    <p className="text-text-secondary text-body-medium-regular">No connections found.</p>
                                </div>
                            )}
                        </>
                    )}
                    {showEmptyStateNoFilters && (
                        <div className="flex flex-col gap-5 p-20 items-center justify-center bg-surface-panel rounded">
                            <h3 className="text-title-body text-text-strong">Connect to an external API</h3>
                            <p className="text-text-secondary text-body-medium-regular">
                                Connections can be created by using{' '}
                                <LinkButton asChild size="lg">
                                    <a href="https://nango.dev/docs/guides/auth/setup#auth-from-your-app" target="_blank" rel="noopener noreferrer">
                                        Nango Connect
                                        <ExternalLink />
                                    </a>
                                </LinkButton>
                                , or manually here.
                            </p>
                            <ButtonLink to={`/${env}/connections/create`} size="lg">
                                Add test connection
                            </ButtonLink>
                        </div>
                    )}

                    {hasNextPage && (
                        <div className="self-center">
                            <Button onClick={() => fetchNextPage()} loading={isFetchingNextPage} variant="outline">
                                Load More
                            </Button>
                        </div>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
};
