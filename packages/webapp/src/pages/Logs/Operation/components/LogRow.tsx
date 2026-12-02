import { format } from 'date-fns';
import { Globe, MessageSquare } from 'lucide-react';
import { forwardRef, Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { StatusIndicator, TableCell, TableRow, Tooltip, TooltipContent, TooltipTrigger } from '@nangohq/design-system';

import { CodeBlock } from '@/components/ui/CodeBlock';
import { cn } from '@/utils/utils';
import { formatDuration } from '../../format';

import type { StatusIndicatorProps, TableRowProps } from '@nangohq/design-system';
import type { LogLevel, MessageRow } from '@nangohq/types';

// Taller open lines don't stick, or they'd cover their own payload.
const MAX_STICKY_ROW_HEIGHT = 120;

const levels: Record<LogLevel, { label: string; tone: StatusIndicatorProps['tone'] }> = {
    error: { label: 'Error', tone: 'danger' },
    warn: { label: 'Warn', tone: 'warning' },
    info: { label: 'Info', tone: 'neutral' },
    debug: { label: 'Debug', tone: 'muted' }
};

const Level: React.FC<{ level: LogLevel }> = ({ level }) => (
    <span className="flex h-8 items-center self-start type-text-regular-xs text-text-secondary">
        <StatusIndicator tone={levels[level].tone} size="sm">
            {levels[level].label}
        </StatusIndicator>
    </span>
);

function messagePayload(message: MessageRow): Record<string, unknown> | null {
    if (!message.meta && !message.error && !message.request && !message.response && !message.retry && !message.persistResults) {
        return null;
    }

    const pl: Record<string, unknown> = message.meta ? { ...message.meta } : {};
    if (message.request) {
        pl.request = message.request;
    }
    if (message.response) {
        pl.response = message.response;
    }
    if (message.retry) {
        pl.retry = message.retry;
    }
    if (message.persistResults) {
        pl.persistResults = message.persistResults;
    }
    if (message.error) {
        pl.error =
            message.error.payload === undefined ? { message: message.error.message } : { message: message.error.message, payload: message.error.payload };
    }
    return pl;
}

function splitUrl(url: string): [head: string, lastSegment: string, query: string] {
    const bare = url.replace(/^https?:\/\//, '');
    const queryStart = bare.indexOf('?');
    const path = queryStart === -1 ? bare : bare.slice(0, queryStart);
    const query = queryStart === -1 ? '' : bare.slice(queryStart);
    const lastSlash = path.lastIndexOf('/');
    if (lastSlash <= 0) {
        return [path, '', query];
    }
    return [path.slice(0, lastSlash), path.slice(lastSlash), query];
}

function breakableUrl(url: string): React.ReactNode {
    return url.split(/(?<=[/.?&=-])/).map((part, index) => (
        <Fragment key={index}>
            {index > 0 && <wbr />}
            {part}
        </Fragment>
    ));
}

const StatusCode: React.FC<{ code: number }> = ({ code }) => <span className={code >= 400 ? 'text-text-danger' : 'text-text-success'}>{code}</span>;

const HttpSummary: React.FC<{ message: MessageRow }> = ({ message }) => {
    const code = message.response?.code;
    const [head, lastSegment, query] = splitUrl(message.request?.url ?? '');
    return (
        <span className="flex min-w-0 gap-[1ch] whitespace-nowrap type-code-regular-sm text-text-secondary" data-ph-mask>
            <span className="text-text-strong">{message.request?.method}</span>
            {code !== undefined && <StatusCode code={code} />}
            <span className="sr-only">{`${head}${lastSegment}${query}`}</span>
            <span aria-hidden className="flex min-w-0">
                <span className="truncate">{head}</span>
                {lastSegment && <span className="max-w-[60%] shrink-0 truncate">{lastSegment}</span>}
                {query && <span className="min-w-[2ch] shrink-1000 truncate">{query}</span>}
            </span>
        </span>
    );
};

interface LogRowProps extends Omit<TableRowProps, 'children' | 'onClick' | 'onKeyDown' | 'details'> {
    message: MessageRow;
    functionName: string | undefined;
    open: boolean;
    onToggle: () => void;
}

export const LogRow = forwardRef<HTMLTableRowElement, LogRowProps>(({ message, functionName, open, onToggle, ...props }, ref) => {
    const isHttp = message.type === 'http' && Boolean(message.request);
    const payload = useMemo(() => messagePayload(message), [message]);
    const json = useMemo(() => (payload ? JSON.stringify(payload, null, 2) : ''), [payload]);
    const source = message.source === 'internal' ? 'Nango' : (functionName ?? 'Function');
    const cellRef = useRef<HTMLTableCellElement>(null);
    const [tall, setTall] = useState(false);

    useLayoutEffect(() => {
        const cell = cellRef.current;
        if (!open || !cell) {
            return;
        }
        const observer = new ResizeObserver(() => setTall(cell.offsetHeight > MAX_STICKY_ROW_HEIGHT));
        observer.observe(cell, { box: 'border-box' });
        return () => observer.disconnect();
    }, [open]);

    const icon = (
        <Tooltip>
            <TooltipTrigger asChild>
                <span className={cn('shrink-0 text-icon-secondary [&>svg]:size-3.5', open ? 'mr-2 inline-flex indent-0 align-[-2px]' : 'flex')}>
                    {isHttp ? <Globe aria-label="HTTP request" /> : <MessageSquare aria-label="Message" />}
                </span>
            </TooltipTrigger>
            <TooltipContent>{isHttp ? 'HTTP request' : 'Message'}</TooltipContent>
        </Tooltip>
    );

    return (
        <TableRow
            ref={ref}
            interactive
            selected={open}
            stickyCells={open && !tall}
            role="row"
            tabIndex={0}
            aria-expanded={open}
            onClick={(event) => {
                const selection = window.getSelection();
                const details = event.currentTarget.querySelector('[data-slot="table-row-details"]');
                if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode) && !details?.contains(selection.anchorNode)) {
                    return;
                }
                onToggle();
            }}
            onKeyDown={(event) => {
                if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    onToggle();
                }
            }}
            details={
                open ? (
                    <div className="flex flex-col gap-2 pb-3 pt-2.5">
                        <div className="flex items-center gap-2 type-text-regular-xs">
                            <span className="text-text-secondary">Source</span>
                            <span className="text-text-default">{source}</span>
                        </div>
                        {payload && <CodeBlock bare language="json" code={json} wrapLines constrainHeight={false} collapsedLines={40} data-ph-mask />}
                    </div>
                ) : undefined
            }
            {...props}
        >
            <TableCell ref={cellRef}>
                <span className="flex h-8 items-center self-start type-code-regular-xs text-text-muted">
                    {format(new Date(message.createdAt), 'HH:mm:ss.SSS')}
                </span>
            </TableCell>
            <TableCell>
                <Level level={message.level} />
            </TableCell>
            <TableCell>
                {open ? (
                    <span
                        className={cn(
                            'min-w-0 flex-1 select-text self-start whitespace-normal py-1.5 pl-5.5 -indent-5.5',
                            isHttp ? 'type-code-regular-sm' : 'type-text-regular-sm',
                            'leading-5'
                        )}
                    >
                        {icon}
                        {isHttp && message.request ? (
                            <span className="break-words type-code-regular-sm leading-5 text-text-secondary" data-ph-mask>
                                <span className="text-text-strong">{message.request.method}</span>{' '}
                                {message.response?.code !== undefined && (
                                    <>
                                        <StatusCode code={message.response.code} />{' '}
                                    </>
                                )}
                                {breakableUrl(message.request.url)}
                            </span>
                        ) : (
                            <span className="whitespace-pre-wrap break-words type-text-regular-sm leading-5 text-text-default" data-ph-mask>
                                {message.message}
                            </span>
                        )}
                    </span>
                ) : (
                    <span className="flex h-8 min-w-0 flex-1 items-center gap-2 self-start">
                        {icon}
                        {isHttp ? (
                            <HttpSummary message={message} />
                        ) : (
                            <span className="truncate type-text-regular-sm text-text-default" data-ph-mask>
                                {message.message}
                            </span>
                        )}
                    </span>
                )}
            </TableCell>
            <TableCell align="end">
                <span className="flex h-8 items-center self-start type-code-regular-xs text-text-muted">
                    {isHttp && message.durationMs !== undefined ? formatDuration(message.durationMs) : null}
                </span>
            </TableCell>
        </TableRow>
    );
});
LogRow.displayName = 'LogRow';
