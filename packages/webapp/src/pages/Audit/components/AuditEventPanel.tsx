import { format } from 'date-fns';
import { ChevronDown, ChevronUp, Maximize2, Minimize2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Button, CopyButton, DockedPanel, LinkButton } from '@nangohq/design-system';

import { TooltipIconButton } from '@/components/patterns/TooltipIconButton';
import { CodeBlock, COLLAPSED_MAX_LENGTH } from '@/components/ui/CodeBlock';
import { actorLabel, environmentLabel, eventLabel, viaLabel } from '../constants';
import { OutcomeStatus } from './OutcomeStatus';

import type { ApiAuditTrailEvent } from '@nangohq/types';

const TARGETS_SHOWN_COLLAPSED = 10;
const JSON_COLLAPSED_LINES = 12;
const PREVIOUS_LABEL = 'Previous event (↑ or K)';
const NEXT_LABEL = 'Next event (↓ or J)';

const Property: React.FC<{ label: string; children: React.ReactNode; copy?: string }> = ({ label, children, copy }) => (
    <>
        <dt className="type-text-regular-xs text-text-secondary">{label}</dt>
        <dd data-ph-mask className="group/row -mx-2 flex min-h-7 min-w-0 items-center gap-2 rounded-ds-xs px-2 type-text-regular-sm text-text-default">
            <div className="min-w-0 flex-1 break-all">{children}</div>
            {copy && (
                <div className="flex shrink-0 transition-opacity duration-100 pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:group-has-[:focus-visible]/row:opacity-100">
                    <CopyButton value={copy} size="xs" label={`Copy ${label.toLowerCase()}`} tooltip="Copy" />
                </div>
            )}
        </dd>
    </>
);

const Targets: React.FC<{ targets: ApiAuditTrailEvent['targets'] }> = ({ targets }) => {
    const [all, setAll] = useState(false);
    if (targets.length === 0) {
        return <span className="text-text-muted">—</span>;
    }
    const hidden = Math.max(targets.length - TARGETS_SHOWN_COLLAPSED, 0);
    const shown = all || hidden === 0 ? targets : targets.slice(0, TARGETS_SHOWN_COLLAPSED);
    return (
        <div className="flex flex-col gap-1 py-1">
            <ul className="flex flex-col gap-1">
                {shown.map((target, index) => (
                    <li key={`${target.type}:${target.id}:${index}`}>{target.display ?? target.id}</li>
                ))}
            </ul>
            {hidden > 0 && (
                <div>
                    <LinkButton tone="accent" size="sm" aria-expanded={all} onClick={() => setAll(!all)}>
                        {all ? 'Show less' : `Show ${hidden.toLocaleString()} more`}
                    </LinkButton>
                </div>
            )}
        </div>
    );
};

const EventJson: React.FC<{ event: ApiAuditTrailEvent }> = ({ event }) => {
    const [expanded, setExpanded] = useState(false);
    const json = useMemo(() => JSON.stringify(event, null, 2), [event]);
    const long = json.length > COLLAPSED_MAX_LENGTH || json.split('\n').length > JSON_COLLAPSED_LINES;

    return (
        <section className="flex flex-col gap-2">
            <div className="flex min-h-7 items-center justify-between gap-2">
                <h3 className="type-label-md text-text-strong">Event JSON</h3>
                <div className="flex items-center gap-1">
                    <CopyButton value={json} size="xs" label="Copy event JSON" tooltip="Copy" />
                    {long && (
                        <Button variant="ghost" size="xs" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                            {expanded ? <Minimize2 /> : <Maximize2 />}
                            {expanded ? 'Collapse' : 'Expand'}
                        </Button>
                    )}
                </div>
            </div>
            <CodeBlock
                bare
                copyable={false}
                language="json"
                code={json}
                wrapLines
                constrainHeight={false}
                collapsedLines={JSON_COLLAPSED_LINES}
                expanded={expanded}
                onExpandedChange={setExpanded}
            />
        </section>
    );
};

export const AuditEventPanel: React.FC<{ event: ApiAuditTrailEvent; onClose: () => void; onPrevious?: () => void; onNext?: () => void }> = ({
    event,
    onClose,
    onPrevious,
    onNext
}) => {
    const contentRef = useRef<HTMLDivElement>(null);
    const via = viaLabel(event.via);

    useEffect(() => {
        const panel = contentRef.current?.closest('[aria-label="Audit event details"]');
        if (!panel?.contains(document.activeElement)) {
            contentRef.current?.focus({ preventScroll: true });
        }
        contentRef.current?.scrollTo({ top: 0 });
    }, [event.id]);

    const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
        }
    };

    return (
        <DockedPanel aria-label="Audit event details" resizeLabel="Resize audit event panel" storageKey="nango:audit:event-panel-width" onKeyDown={onKeyDown}>
            <div ref={contentRef} tabIndex={-1} className="isolate h-full min-h-0 overflow-y-auto select-text outline-none">
                <header className="sticky top-0 z-20 flex items-start gap-3 border-b border-border-muted bg-surface-panel py-3.5 pr-4 pl-5">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex type-text-regular-sm text-text-default">
                            <OutcomeStatus outcome={event.outcome} />
                        </div>
                        <h2 className="truncate type-text-medium-md text-text-strong">{eventLabel(event)}</h2>
                        <span className="type-code-regular-sm text-text-secondary">{format(new Date(event.occurredAt), 'MMM d, yyyy, HH:mm:ss.SSS')}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                        <TooltipIconButton variant="ghost" size="sm" label={PREVIOUS_LABEL} onClick={onPrevious} disabled={!onPrevious}>
                            <ChevronUp className="size-4" />
                        </TooltipIconButton>
                        <TooltipIconButton variant="ghost" size="sm" label={NEXT_LABEL} onClick={onNext} disabled={!onNext}>
                            <ChevronDown className="size-4" />
                        </TooltipIconButton>
                        <TooltipIconButton variant="ghost" size="sm" label="Close (Esc)" onClick={onClose}>
                            <X />
                        </TooltipIconButton>
                    </div>
                </header>

                <div className="flex flex-col gap-6 px-6 py-5">
                    <dl className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-y-0.5">
                        <Property label="Actor">{actorLabel(event.actor)}</Property>
                        {via && <Property label="Via">{via}</Property>}
                        <Property label={event.targets.length > 1 ? `Targets · ${event.targets.length.toLocaleString()}` : 'Target'}>
                            <Targets key={event.id} targets={event.targets} />
                        </Property>
                        <Property label="Environment">{environmentLabel(event)}</Property>
                        {event.context.ip && (
                            <Property label="IP" copy={event.context.ip}>
                                <span className="type-code-regular-sm">{event.context.ip}</span>
                            </Property>
                        )}
                        {event.context.userAgent && <Property label="User agent">{event.context.userAgent}</Property>}
                        <Property label="Event ID" copy={event.id}>
                            <span className="type-code-regular-sm">{event.id}</span>
                        </Property>
                        <Property label="Version">
                            <span className="type-code-regular-sm">{event.version}</span>
                        </Property>
                    </dl>
                    <EventJson key={event.id} event={event} />
                </div>
            </div>
        </DockedPanel>
    );
};
