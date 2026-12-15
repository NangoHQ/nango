import { Info } from 'lucide-react';
import { useState } from 'react';
import { useLocalStorage } from 'react-use';

import { Alert, AlertActions, AlertButton, AlertDescription, AlertTitle } from '@nangohq/design-system';

import { DestructiveActionModal } from '@/components/patterns/DestructiveActionModal';
import { PermissionGate } from '@/components/patterns/PermissionGate';
import { useAgentSetupKey, useDeleteApiKey } from '@/hooks/useApiKeys';
import { usePermissions } from '@/hooks/usePermissions';
import { useToast } from '@/hooks/useToast';
import { apiErrorMessage } from '@/pages/Environment/Settings/utils';
import { LocalStorageKeys } from '@/utils/local-storage';

function formatExpiry(dateStr: string): string {
    return new Date(dateStr).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export const AgentSetupKeyBanner: React.FC<{ env: string; className?: string }> = ({ env, className }) => {
    const { can } = usePermissions();
    const { data } = useAgentSetupKey(env, { enabled: can('environment:api_keys:list') });
    const { mutateAsync: deleteApiKey } = useDeleteApiKey(env);
    const [dismissedKeyUuid, setDismissedKeyUuid] = useLocalStorage<string>(LocalStorageKeys.AgentSetupKeyBannerDismissed);
    const [revokeOpen, setRevokeOpen] = useState(false);
    const { toast } = useToast();

    const key = data?.data;
    if (!key || key.uuid === dismissedKeyUuid) {
        return null;
    }

    const onRevoke = async () => {
        try {
            await deleteApiKey(key.id);
            setRevokeOpen(false);
            toast({ title: 'Agent API key revoked', variant: 'success' });
        } catch (err) {
            toast({ title: apiErrorMessage(err, 'Failed to revoke the agent API key'), variant: 'error' });
        }
    };

    return (
        <div className={className}>
            <Alert variant="info" size="wide" role="note" dismissLabel="Dismiss agent API key banner" onDismiss={() => setDismissedKeyUuid(key.uuid)}>
                <Info />
                <AlertTitle>An agent&apos;s API key is active in {env}</AlertTitle>
                <AlertDescription>
                    {key.display_name} was created during signup and keeps working until {formatExpiry(key.expires_at)}. Revoke it once your app uses your own
                    key.
                </AlertDescription>
                <AlertActions>
                    <PermissionGate asChild condition={can('environment:api_keys:delete')}>
                        {(allowed) => (
                            <AlertButton disabled={!allowed} onClick={() => setRevokeOpen(true)}>
                                Revoke key
                            </AlertButton>
                        )}
                    </PermissionGate>
                </AlertActions>
            </Alert>
            <DestructiveActionModal
                title="Revoke the agent's API key?"
                description={
                    <>
                        Anything still using <strong className="text-text-strong">{key.display_name}</strong> loses access immediately. This can&apos;t be
                        undone.
                    </>
                }
                confirmationKeyword={key.display_name}
                confirmButtonText="Revoke key"
                onConfirm={onRevoke}
                open={revokeOpen}
                onOpenChange={setRevokeOpen}
            />
        </div>
    );
};
