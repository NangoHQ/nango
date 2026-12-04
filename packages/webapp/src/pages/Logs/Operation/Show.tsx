import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ArrowUpRight, Check, CircleAlert, Clock, Copy, Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useInterval } from 'react-use';

import { Button, COPY_BUTTON_RESET_MS, CopyButton, copyText, LinkButton } from '@nangohq/design-system';

import { CodeBlock, COLLAPSED_MAX_LENGTH } from '@/components/ui/CodeBlock';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { usePageVisible } from '@/hooks/usePageVisible';
import { useGetOperation } from '../../../hooks/useLogs';
import { useStore } from '../../../store';
import { APIError } from '../../../utils/api';
import { globalEnv } from '../../../utils/env';
import { getRunTime } from '../../../utils/utils';
import { OperationProperties } from '../components/OperationProperties';
import { OperationStatus } from '../components/OperationStatus';
import { LOG_RETENTION_DOCS_URL } from '../constants';
import { operationTypeLabel } from '../format';
import { Elapsed } from '../OperationCells';
import { findListedOperation, syncOperationIntoLists } from '../operationSync';
import { useStickyHeight } from '../useStickyHeight';
import { Logs } from './components/Logs';

import type { ApiError, OperationRow } from '@nangohq/types';

const PAYLOAD_COLLAPSED_LINES = 9;

const PanelHeader: React.FC<{ actions: React.ReactNode; children?: React.ReactNode }> = ({ actions, children }) => {
    const ref = useStickyHeight<HTMLElement>('--panel-header-height');
    return (
        <header ref={ref} className="sticky top-0 z-20 flex items-start gap-3 border-b border-border-muted bg-surface-panel py-3.5 pr-4 pl-5">
            <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
            <div className="flex shrink-0 items-center gap-0.5">{actions}</div>
        </header>
    );
};

const OperationHeading: React.FC<{ operation: OperationRow }> = ({ operation }) => {
    const { type, action } = operationTypeLabel(operation);
    const duration = operation.endedAt && operation.startedAt ? getRunTime(operation.startedAt, operation.endedAt) : null;

    return (
        <>
            <div className="flex type-text-regular-sm text-text-default">
                <OperationStatus state={operation.state} />
            </div>
            <h2 className="flex min-w-0 items-baseline gap-1.5 type-text-medium-md text-text-strong">
                <span className="shrink-0">{type}</span>
                <span className="shrink-0 text-text-secondary">{action}</span>
                {operation.syncConfigName && (
                    <>
                        <span aria-hidden className="text-text-muted">
                            ·
                        </span>
                        <span className="truncate type-code-medium-md">{operation.syncConfigName}</span>
                    </>
                )}
            </h2>
            <div className="flex items-center gap-1.5 type-code-regular-sm text-text-secondary">
                <span>{format(new Date(operation.createdAt), 'MMM d, yyyy, HH:mm:ss.SSS')}</span>
                {duration && (
                    <>
                        <span aria-hidden>·</span>
                        <span>{duration}</span>
                    </>
                )}
                {!duration && operation.state === 'running' && operation.startedAt && (
                    <>
                        <span aria-hidden>·</span>
                        <span className="text-text-muted">
                            <Elapsed startedAt={operation.startedAt} />
                        </span>
                    </>
                )}
            </div>
        </>
    );
};

const CopyTextButton: React.FC<{ value: string; label: string }> = ({ value, label }) => {
    const [copied, setCopied] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);

    const onClick = async () => {
        try {
            await copyText(value);
        } catch {
            return;
        }
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), COPY_BUTTON_RESET_MS);
    };

    return (
        <>
            <Button variant="ghost" size="xs" aria-label={label} onClick={() => void onClick()}>
                {copied ? <Check /> : <Copy />}
                {copied ? 'Copied' : 'Copy'}
            </Button>
            <span role="status" aria-live="polite" className="sr-only">
                {copied ? 'Copied' : ''}
            </span>
        </>
    );
};

const Payload: React.FC<{ payload: Record<string, unknown> | null }> = ({ payload }) => {
    const [expanded, setExpanded] = useState(false);
    const json = useMemo(() => (payload ? JSON.stringify(payload, null, 2) : ''), [payload]);
    const long = useMemo(() => json.length > COLLAPSED_MAX_LENGTH || json.split('\n').length > PAYLOAD_COLLAPSED_LINES, [json]);

    return (
        <section className="flex flex-col gap-2">
            <div className="flex min-h-7 items-center justify-between gap-2">
                <h3 className="type-label-md text-text-strong">Payload</h3>
                {payload && (
                    <div className="flex items-center gap-1">
                        <CopyTextButton value={json} label="Copy payload" />
                        {long && (
                            <Button variant="ghost" size="xs" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                                {expanded ? <Minimize2 /> : <Maximize2 />}
                                {expanded ? 'Collapse' : 'Expand'}
                            </Button>
                        )}
                    </div>
                )}
            </div>
            {payload ? (
                <CodeBlock
                    bare
                    copyable={false}
                    language="json"
                    code={json}
                    wrapLines
                    constrainHeight={false}
                    collapsedLines={PAYLOAD_COLLAPSED_LINES}
                    expanded={expanded}
                    onExpandedChange={setExpanded}
                />
            ) : (
                <p className="type-text-regular-sm text-text-muted">No payload.</p>
            )}
        </section>
    );
};

const PROPERTY_SKELETON_WIDTHS = ['45%', '60%', '35%', '55%', '40%'];
const LOG_SKELETON_WIDTHS = ['90%', '75%', '85%', '60%'];

export interface PanelActionsOptions {
    navigation: boolean;
    copyLink: boolean;
}

export const ShowOperation: React.FC<{ operationId: string; actions: (options: PanelActionsOptions) => React.ReactNode }> = ({ operationId, actions }) => {
    const env = useStore((state) => state.env);
    const { operation, loading, error, trigger } = useGetOperation(env, { operationId });
    const errorCode = error instanceof APIError ? (error.json as ApiError<string> | undefined)?.error?.code : undefined;
    const isNotFound = errorCode === 'not_found' || errorCode === 'invalid_uri_params';

    const queryClient = useQueryClient();
    useEffect(() => {
        if (operation) {
            syncOperationIntoLists(queryClient, env, operation);
        }
    }, [queryClient, env, operation]);

    const isLive = useMemo(() => {
        if (isNotFound) {
            return false;
        }
        // We keep refreshing N seconds after end to catch logs that could be indexed after the operation is done
        return !operation || !operation.endedAt || new Date(operation.endedAt).getTime() > Date.now() - 160_000;
    }, [operation, isNotFound]);

    const payload = useMemo(() => {
        if (!operation?.meta && !operation?.request && !operation?.response && !operation?.error) {
            return null;
        }

        const pl: Record<string, any> = operation.meta ? { ...operation.meta } : {};
        if (operation.request) {
            pl.request = operation.request;
        }
        if (operation.response) {
            pl.response = operation.response;
        }
        if (operation.error) {
            pl.error = { message: operation.error.message };
            if (operation.error.payload !== undefined) {
                pl.error.payload = operation.error.payload;
            }
        }
        return pl;
    }, [operation?.meta, operation?.request, operation?.response, operation?.error]);

    const pageVisible = usePageVisible(() => {
        if (isLive) {
            trigger();
        }
    });
    useInterval(trigger, isLive && pageVisible ? 5000 : null);

    if (loading) {
        return (
            <div aria-busy="true">
                <PanelHeader actions={actions({ navigation: true, copyLink: true })}>
                    <Skeleton className="w-16" />
                    <Skeleton className="h-5 w-56" />
                    <Skeleton className="w-44" />
                </PanelHeader>
                <div className="flex flex-col gap-6 px-6 py-5">
                    <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-y-3">
                        {PROPERTY_SKELETON_WIDTHS.map((width, i) => (
                            <Fragment key={i}>
                                <Skeleton className="w-16" />
                                <Skeleton style={{ width }} />
                            </Fragment>
                        ))}
                    </div>
                    <section className="flex flex-col gap-2">
                        <h3 className="flex min-h-7 items-center type-label-md text-text-strong">Payload</h3>
                        <Skeleton className="h-32 w-full rounded-md" />
                    </section>
                    <section className="flex flex-col gap-2">
                        <h3 className="flex min-h-7 items-center type-label-md text-text-strong">Logs</h3>
                        {LOG_SKELETON_WIDTHS.map((width, i) => (
                            <Skeleton key={i} style={{ width }} />
                        ))}
                    </section>
                </div>
            </div>
        );
    }

    if (isNotFound) {
        return (
            <>
                <PanelHeader actions={actions({ navigation: false, copyLink: false })}>
                    <h2 className="type-text-medium-md text-text-strong">Operation not found</h2>
                    <span className="truncate type-code-regular-sm text-text-secondary">{operationId}</span>
                </PanelHeader>
                <EmptyState
                    className="px-8 pt-12 pb-30"
                    icon={<Clock />}
                    title="This operation isn't available"
                    description={`Operations are deleted after ${globalEnv.logsRetentionDays} days. If this link is newer, it may be from another environment.`}
                    actions={
                        <LinkButton asChild tone="accent" size="sm" rightIcon={<ArrowUpRight />}>
                            <a href={LOG_RETENTION_DOCS_URL} target="_blank" rel="noreferrer">
                                About log retention
                            </a>
                        </LinkButton>
                    }
                />
            </>
        );
    }

    if (!operation) {
        const listed = findListedOperation(queryClient, env, operationId);
        return (
            <>
                <PanelHeader actions={actions({ navigation: true, copyLink: false })}>{listed && <OperationHeading operation={listed} />}</PanelHeader>
                <EmptyState
                    className="px-8 pt-12 pb-30"
                    icon={<CircleAlert />}
                    title="Couldn't load this operation"
                    description="Its details, payload and logs didn't load. Try again in a moment."
                    detail={
                        <div className="flex items-center gap-1 type-code-regular-sm text-text-muted">
                            {operationId}
                            <CopyButton value={operationId} size="xs" label="Copy operation ID" tooltip="Copy" />
                        </div>
                    }
                    actions={
                        <Button variant="outline" size="sm" onClick={trigger}>
                            <RotateCcw />
                            Try again
                        </Button>
                    }
                />
            </>
        );
    }

    return (
        <>
            <PanelHeader actions={actions({ navigation: true, copyLink: true })}>
                <OperationHeading operation={operation} />
            </PanelHeader>
            <div className="flex flex-col gap-6 px-6 py-5">
                <OperationProperties env={env} operation={operation} />
                <Payload payload={payload} />
                <Logs operation={operation} operationId={operationId} isLive={isLive} />
            </div>
        </>
    );
};
