import { ArrowRight, CircleCheck, Plus, Zap } from 'lucide-react';

import { Alert, AlertActions, AlertDescription, AlertTitle } from '@nangohq/design-system';

import { AlertButtonLink } from '@/components/ui/AlertButtonLink';
import { Skeleton } from '@/components/ui/Skeleton';
import { trackSetupButtonClick } from '../analytics';
import { pluralize } from '../catalog.utils';

import type { ApiProviderListItem } from '@nangohq/types';

export type ProviderCalloutState =
    | { kind: 'loading' }
    | { kind: 'configured'; integrationIds: string[] }
    | { kind: 'instant-managed'; authMode: ApiProviderListItem['authMode'] }
    | { kind: 'instant-api-key' }
    | { kind: 'instant-mcp' }
    | { kind: 'instant-other' }
    | { kind: 'none' };

interface ProviderCalloutProps {
    state: ProviderCalloutState;
    displayName: string;
    provider: string;
    env: string;
    canAddAnother: boolean;
    customSetupLabel?: string | undefined;
}

export const ProviderCallout: React.FC<ProviderCalloutProps> = ({ state, displayName, provider, env, canAddAnother, customSetupLabel }) => {
    if (state.kind === 'none') {
        return null;
    }

    if (state.kind === 'loading') {
        return <Skeleton className="h-[62px] w-full" />;
    }

    const onlyIntegrationId = state.kind === 'configured' && state.integrationIds.length === 1 ? state.integrationIds[0] : undefined;
    if (state.kind === 'configured') {
        return (
            <Alert variant="success" size="wide" role="note">
                <CircleCheck />
                <AlertTitle>
                    {onlyIntegrationId ? `${displayName} integration` : pluralize(state.integrationIds.length, `${displayName} integration`)} set up in {env}
                </AlertTitle>
                <AlertDescription>
                    {onlyIntegrationId ? 'Manage it from its integration page' : 'Manage them from Integrations'}
                    {canAddAnother ? ', or add another one, e.g. with different scopes.' : '.'}
                </AlertDescription>
                <AlertActions>
                    {canAddAnother && (
                        <AlertButtonLink to={`/${env}/catalog/${provider}/add`} onClick={() => trackSetupButtonClick(provider, 'callout', 'form')}>
                            <Plus /> Add another
                        </AlertButtonLink>
                    )}
                    {onlyIntegrationId ? (
                        <AlertButtonLink to={`/${env}/integrations/${encodeURIComponent(onlyIntegrationId)}`}>
                            View integration <ArrowRight />
                        </AlertButtonLink>
                    ) : (
                        <AlertButtonLink to={`/${env}/integrations?provider=${encodeURIComponent(provider)}`}>
                            View in Integrations <ArrowRight />
                        </AlertButtonLink>
                    )}
                </AlertActions>
            </Alert>
        );
    }

    return (
        <Alert variant="neutral" size="wide" cta="button" role="note">
            <Zap data-filled />
            <AlertTitle>Instant setup</AlertTitle>
            <AlertDescription>{getInstantSetupCopy(state, displayName)}</AlertDescription>
            {customSetupLabel && canAddAnother && (
                <AlertActions>
                    <AlertButtonLink to={`/${env}/catalog/${provider}/add?app=custom`} onClick={() => trackSetupButtonClick(provider, 'callout', 'advanced')}>
                        {customSetupLabel} <ArrowRight />
                    </AlertButtonLink>
                </AlertActions>
            )}
        </Alert>
    );
};

function getInstantSetupCopy(state: Extract<ProviderCalloutState, { kind: `instant-${string}` }>, displayName: string): string {
    switch (state.kind) {
        case 'instant-managed': {
            const app = state.authMode === 'APP' ? 'app' : 'OAuth app';
            return `Use Nango's ${app} and skip ${displayName}'s developer app review. You can switch to your own app any time.`;
        }
        case 'instant-api-key':
            return 'Your users will add their own API key when they connect. Nango provides a step-by-step guide for them.';
        case 'instant-mcp':
            return `Your users will sign in to ${displayName} when they connect. No developer app needed.`;
        case 'instant-other':
            return 'Your users will add their own credentials when they connect. Nango provides a step-by-step guide for them.';
    }
}
