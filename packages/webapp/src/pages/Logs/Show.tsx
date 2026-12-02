import { useQueryState } from 'nuqs';
import { useCallback, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link } from 'react-router-dom';

import { DockedPanelLayout, DockedPanelMain } from '@nangohq/design-system';

import DashboardLayout from '../../layout/DashboardLayout';
import { useStore } from '../../store';
import { track } from '../../utils/analytics';
import { globalEnv } from '../../utils/env';
import { formatQuantity } from '../../utils/utils';
import { McpBanner } from './components/McpBanner';
import { OperationPanel } from './components/OperationPanel';
import { OperationsToolbar } from './components/OperationsToolbar';
import { SearchAllOperations } from './components/SearchAllOperations';
import { navigationDirection, neighbourId } from './operationNavigation';

import type { LogsListState } from './listState';

function toolbarCount(state: LogsListState, total: number): React.ReactNode {
    if (state === 'loading') {
        return 'Loading…';
    }
    if (state !== 'rows') {
        return null;
    }
    return (
        <span>
            {formatQuantity(total)}
            <span className="sr-only @min-[1180px]:not-sr-only"> {total === 1 ? 'operation' : 'operations'} found</span>
        </span>
    );
}

function focusedRowId(target: EventTarget | null): string | null {
    return target instanceof HTMLElement ? (target.closest<HTMLElement>('tr[data-operation-id]')?.dataset['operationId'] ?? null) : null;
}

export const LogsShow: React.FC = () => {
    const env = useStore((state) => state.env);
    const [operationId, setOperationId] = useQueryState('operationId', { history: 'push' });
    const [loadedIds, setLoadedIds] = useState<string[]>([]);

    const onSelectOperation = useCallback(
        (open: boolean, id: string) => {
            if (open) {
                track('logs:operation_view', {});
            }
            void setOperationId(open ? id : null);
        },
        [setOperationId]
    );

    const [total, setTotal] = useState(0);
    const [listState, setListState] = useState<LogsListState>('loading');
    const [lastOperationId, setLastOperationId] = useState<string | null>(null);
    useEffect(() => {
        if (operationId) {
            setLastOperationId(operationId);
        }
    }, [operationId]);
    const cursorId = operationId ?? (lastOperationId && loadedIds.includes(lastOperationId) ? lastOperationId : null);
    const previousId = operationId ? neighbourId(loadedIds, operationId, 'previous') : null;
    const nextId = operationId ? neighbourId(loadedIds, operationId, 'next') : null;
    const goTo = useCallback(
        (id: string | null) => {
            if (id) {
                void setOperationId(id, { history: 'replace' });
            }
        },
        [setOperationId]
    );

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const rowId = focusedRowId(event.target);
            if (event.key === 'Enter' && rowId) {
                event.preventDefault();
                onSelectOperation(rowId !== operationId, rowId);
                return;
            }
            if (event.key === 'Enter' && !operationId && cursorId && event.target === document.body) {
                event.preventDefault();
                onSelectOperation(true, cursorId);
                return;
            }
            const direction = navigationDirection(event);
            if (!direction || (!operationId && !rowId && event.target !== document.body)) {
                return;
            }
            const id = neighbourId(loadedIds, operationId ?? rowId ?? cursorId, direction);
            if (!id) {
                return;
            }
            event.preventDefault();
            if (operationId) {
                goTo(id);
            } else {
                onSelectOperation(true, id);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [operationId, cursorId, loadedIds, goTo, onSelectOperation]);

    if (!globalEnv.features.logs) {
        return (
            <DashboardLayout>
                <Helmet>
                    <title>Logs - Nango</title>
                </Helmet>
                <div className="flex gap-2 flex-col border border-border-muted rounded-md items-center text-text-strong text-center p-10 py-20">
                    <h2 className="text-xl text-center">Logs not configured</h2>
                    <div className="text-sm text-text-muted">
                        Follow{' '}
                        <Link to="https://nango.dev/docs/guides/platform/self-hosting/self-managed#logs" className="text-text-link">
                            these instructions
                        </Link>{' '}
                        to configure logs.
                    </div>
                </div>
            </DashboardLayout>
        );
    }

    return (
        <DashboardLayout className="h-full p-0">
            <Helmet>
                <title>Logs - Nango</title>
            </Helmet>

            <div key={env} className="flex h-full min-h-0 flex-col gap-3 pt-5">
                {listState !== 'empty' && (
                    <div className="px-5 empty:hidden">
                        <McpBanner />
                    </div>
                )}
                <div className="@container px-5">
                    <OperationsToolbar count={toolbarCount(listState, total)} />
                </div>
                <DockedPanelLayout>
                    <DockedPanelMain>
                        <SearchAllOperations
                            onSelectOperation={onSelectOperation}
                            selectedOperationId={operationId}
                            tabStopOperationId={cursorId}
                            onLoadedIdsChange={setLoadedIds}
                            onTotalChange={setTotal}
                            onStateChange={setListState}
                            panelOpen={Boolean(operationId)}
                        />
                    </DockedPanelMain>
                    {operationId && (
                        <OperationPanel
                            operationId={operationId}
                            onClose={() => void setOperationId(null)}
                            onPrevious={previousId ? () => goTo(previousId) : undefined}
                            onNext={nextId ? () => goTo(nextId) : undefined}
                        />
                    )}
                </DockedPanelLayout>
            </div>
        </DashboardLayout>
    );
};
