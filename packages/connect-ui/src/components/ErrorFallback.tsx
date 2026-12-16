import { AppWindow, CircleAlert, TimerOff } from 'lucide-react';
import { useMount } from 'react-use';

import { APIError } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { reportFailure } from '@/lib/sentry';
import { telemetry } from '@/lib/telemetry';
import { Screen } from './Screen';
import { IconTile } from './Tile';

import type { ErrorComponentProps } from '@tanstack/react-router';

export const ErrorFallback: React.FC<{ error?: unknown }> = ({ error }) => {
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
    return <Screen centered description={t('status.errorDescription')} tile={<IconTile icon={CircleAlert} />} title={t('status.errorTitle')} />;
};

export const ErrorFallbackGlobal: React.FC<ErrorComponentProps> = ({ error }) => {
    return (
        <div className="absolute h-screen w-screen flex items-center justify-center sm:p-14 bg-surface-scrim">
            <div
                aria-labelledby="connect-ui-title"
                className="flex flex-col w-full h-full sm:w-[450px] sm:h-[650px] sm:rounded-ds-md sm:border sm:border-border-default bg-surface-panel text-text-default overflow-hidden"
                role="dialog"
            >
                <ErrorFallback error={error} />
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
