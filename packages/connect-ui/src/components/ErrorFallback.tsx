import { useQueryErrorResetBoundary } from '@tanstack/react-query';
import { AppWindow, CircleAlert, TimerOff } from 'lucide-react';
import { useMount } from 'react-use';

import { Button } from '@nangohq/design-system';

import { APIError } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { reportFailure } from '@/lib/sentry';
import { useGlobal } from '@/lib/store';
import { telemetry } from '@/lib/telemetry';
import { cn } from '@/lib/utils';
import { Screen } from './Screen';
import { IconTile } from './Tile';

import type { ErrorComponentProps } from '@tanstack/react-router';
import type { FallbackProps } from 'react-error-boundary';

export const ErrorFallback: React.FC<{ error?: unknown; onRetry?: () => void }> = ({ error, onRetry }) => {
    const { t } = useI18n();
    const expired = error instanceof APIError && error.details.res.status === 401;

    useMount(() => {
        if (!expired) {
            telemetry('view:unknown_error');
            reportFailure(error);
        }
    });

    if (expired) {
        return <Screen centered description={t('status.expiredDescription')} tile={<IconTile icon={TimerOff} />} title={t('status.expiredTitle')} />;
    }
    return (
        <Screen
            centered
            action={
                onRetry && (
                    <Button size="lg" variant="secondary" onClick={onRetry}>
                        {t('common.tryAgain')}
                    </Button>
                )
            }
            description={t('status.errorDescription')}
            tile={<IconTile icon={CircleAlert} />}
            title={t('status.errorTitle')}
        />
    );
};

export const BoundaryErrorFallback: React.FC<FallbackProps> = ({ error, resetErrorBoundary }) => {
    return <ErrorFallback error={error as unknown} onRetry={resetErrorBoundary} />;
};

function useRouteRetry(reset: () => void) {
    const { reset: resetQueries } = useQueryErrorResetBoundary();
    return () => {
        resetQueries();
        reset();
    };
}

export const RouteErrorFallback: React.FC<ErrorComponentProps> = ({ error, reset }) => {
    const onRetry = useRouteRetry(reset);
    return <ErrorFallback error={error} onRetry={onRetry} />;
};

export const ErrorFallbackGlobal: React.FC<ErrorComponentProps> = ({ error, reset }) => {
    const isAuthLink = useGlobal((state) => state.isAuthLink);
    const onRetry = useRouteRetry(reset);

    return (
        <div
            className={cn(
                'absolute h-screen w-screen overflow-hidden flex flex-col justify-center items-center sm:p-14',
                isAuthLink ? 'bg-surface-canvas' : 'bg-surface-scrim'
            )}
        >
            <div
                aria-labelledby="connect-ui-title"
                className="flex flex-col w-full h-full sm:w-[450px] sm:h-[650px] sm:rounded-ds-md sm:border sm:border-border-default sm:shadow-container-panel bg-surface-panel text-text-default overflow-hidden"
                role="dialog"
            >
                <ErrorFallback error={error} onRetry={onRetry} />
            </div>
        </div>
    );
};

export const OpenedDirectly: React.FC = () => {
    const { t } = useI18n();

    return (
        <Screen
            centered
            hideHeader
            description={t('status.openedDirectlyDescription')}
            tile={<IconTile icon={AppWindow} />}
            title={t('status.openedDirectlyTitle')}
        />
    );
};
