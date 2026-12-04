import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { Button, CopyButton, LinkButton } from '@nangohq/design-system';

import { Screen } from '@/components/Screen';
import { IntegrationTile } from '@/components/Tile';
import { useI18n } from '@/lib/i18n';
import { compactErrorDisplay } from '@/lib/utils';

import type { Integration } from './formDefinition';

export const FailedView: React.FC<{
    integration: Integration;
    displayName: string;
    error: string | null;
    onRetry: () => void;
}> = ({ integration, displayName, error, onRetry }) => {
    const { t } = useI18n();
    const [showErrorDetails, setShowErrorDetails] = useState(false);
    const details = error ? compactErrorDisplay(error) : null;

    return (
        <Screen
            action={
                <Button size="lg" variant="secondary" onClick={onRetry}>
                    {t('common.tryAgain')}
                </Button>
            }
            back={{ onClick: onRetry }}
            description={t('go.failedDescription', { provider: displayName })}
            tile={<IntegrationTile logo={integration.logo} name={displayName} status="error" />}
            title={t('go.failedTitle', { provider: displayName })}
        >
            {details && (
                <div className="flex flex-col items-start gap-1">
                    <LinkButton
                        aria-controls={showErrorDetails ? 'error-details-panel' : undefined}
                        aria-expanded={showErrorDetails}
                        leftIcon={showErrorDetails ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
                        size="sm"
                        tone="neutral"
                        onClick={() => setShowErrorDetails((v) => !v)}
                    >
                        {showErrorDetails ? t('go.hideErrorDetails') : t('go.showErrorDetails')}
                    </LinkButton>
                    {showErrorDetails && (
                        <div
                            className="flex items-start gap-2.5 w-full p-5 rounded-ds-xs border-ds-hairline border-border-default bg-surface-page"
                            id="error-details-panel"
                        >
                            <pre className="flex-1 min-w-0 type-code-regular-xs text-text-default whitespace-pre-wrap break-words">{details}</pre>
                            <CopyButton inline copiedLabel={t('common.copied')} label={t('go.copyErrorDetails')} size="xs" value={details} />
                        </div>
                    )}
                </div>
            )}
        </Screen>
    );
};
