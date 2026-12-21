import { Button } from '@nangohq/design-system';

import { Screen } from '@/components/Screen';
import { IntegrationTile } from '@/components/Tile';
import { triggerClose } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import { useGlobal } from '@/lib/store';

import type { Integration } from './formDefinition';

export const SuccessView: React.FC<{ integration: Integration; displayName: string }> = ({ integration, displayName }) => {
    const { t } = useI18n();
    const isAuthLink = useGlobal((state) => state.isAuthLink);

    return (
        <Screen
            centered={isAuthLink}
            action={
                !isAuthLink && (
                    <Button size="lg" variant="secondary" onClick={() => triggerClose('click:finish')}>
                        {t('common.close')}
                    </Button>
                )
            }
            description={isAuthLink ? t('go.successDescriptionTab') : t('go.successDescription')}
            tile={<IntegrationTile logo={integration.logo} name={displayName} status="success" />}
            title={t('go.successTitle', { provider: displayName })}
        />
    );
};
