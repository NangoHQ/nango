import { useQueryState } from 'nuqs';
import { useCallback, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link } from 'react-router-dom';

import { DockedPanelLayout, DockedPanelMain } from '@nangohq/design-system';

import { useListKeyboardNavigation } from '../../hooks/useListKeyboardNavigation';
import DashboardLayout from '../../layout/DashboardLayout';
import { useStore } from '../../store';
import { track } from '../../utils/analytics';
import { globalEnv } from '../../utils/env';
import { neighbourId } from '../../utils/listNavigation';
import { formatQuantity } from '../../utils/utils';
import { McpBanner } from './components/McpBanner';
import { OperationPanel } from './components/OperationPanel';
import { OperationsToolbar } from './components/OperationsToolbar';
import { SearchAllOperations } from './components/SearchAllOperations';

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

    const { cursorId } = useListKeyboardNavigation({
        ids: loadedIds,
        selectedId: operationId,
        rowAttribute: 'data-operation-id',
        onSelect: onSelectOperation,
        onGoTo: goTo
    });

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
