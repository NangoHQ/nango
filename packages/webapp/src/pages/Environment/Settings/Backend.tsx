import { AlertTriangle, ArrowUpRight, Info, RotateCcw } from 'lucide-react';
import { useState } from 'react';

import { Alert, AlertActions, AlertButton, AlertDescription, Button, InlineCode } from '@nangohq/design-system';

import { EditableInput } from '@/components/patterns/EditableInput';
import { PermissionGate } from '@/components/patterns/PermissionGate';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { usePermissions } from '@/hooks/usePermissions';
import { useEnvironment, usePatchEnvironment } from '../../../hooks/useEnvironment';
import { useToast } from '../../../hooks/useToast';
import { useStore } from '../../../store';
import { SettingsCard, SettingsDocsLink } from './components/SettingsCard';
import { apiErrorMessage } from './utils';

const CALLBACK_DOCS_URL = 'https://nango.dev/docs/guides/auth/setup#custom-oauth-callback-url-optional';

export const BackendSettings: React.FC = () => {
    const { toast } = useToast();
    const { confirm, DialogComponent } = useConfirmDialog();

    const env = useStore((state) => state.env);
    const { data } = useEnvironment(env);
    const environmentAndAccount = data?.environmentAndAccount;
    const { mutateAsync: patchEnvironmentAsync, isPending } = usePatchEnvironment(env);

    const { can } = usePermissions();
    const canEditEnvironment = can('environment:settings:update');

    const [isEditing, setIsEditing] = useState(false);
    const [resetKey, setResetKey] = useState(0);

    if (!environmentAndAccount) {
        return null;
    }

    const { callback_url: callbackUrl, default_callback_url: defaultCallbackUrl } = environmentAndAccount.environment;
    const isCustom = callbackUrl !== defaultCallbackUrl;

    const saveCallbackUrl = async (value: string) => {
        try {
            await patchEnvironmentAsync({ callback_url: value });
            toast({ title: 'Callback URL updated', variant: 'success' });
        } catch (err) {
            toast({ title: apiErrorMessage(err, 'Failed to update callback URL'), variant: 'error' });
            throw err;
        }
    };

    const onResetClicked = async () => {
        await confirm({
            icon: <AlertTriangle />,
            title: 'Reset callback URL to default?',
            description: `The callback URL will change to ${defaultCallbackUrl}. Update the registered callback URL with all OAuth API providers, or authorization attempts will fail.`,
            confirmButtonText: 'Reset to default',
            confirmVariant: 'danger',
            onConfirm: async () => {
                try {
                    await patchEnvironmentAsync({ callback_url: null });
                    setResetKey((k) => k + 1);
                    toast({ title: 'Callback URL reset to default', variant: 'success' });
                } catch (err) {
                    toast({ title: apiErrorMessage(err, 'Failed to reset callback URL'), variant: 'error' });
                    throw err;
                }
            }
        });
    };

    return (
        <SettingsCard
            title="Callback URL"
            action={
                <div className="flex items-center gap-1">
                    {isCustom && !isEditing && (
                        <PermissionGate condition={canEditEnvironment}>
                            {(allowed) => (
                                <Button variant="ghost" size="sm" disabled={!allowed || isPending} onClick={() => void onResetClicked()}>
                                    <RotateCcw />
                                    Reset to default
                                </Button>
                            )}
                        </PermissionGate>
                    )}
                    <SettingsDocsLink href={CALLBACK_DOCS_URL}>Setup guide</SettingsDocsLink>
                </div>
            }
        >
            {DialogComponent}
            <EditableInput
                // EditableInput reads initialValue only on mount, so remount it when a reset changes the URL.
                key={resetKey}
                id="callback_url"
                mono
                initialValue={callbackUrl}
                onEditingChange={setIsEditing}
                onSave={saveCallbackUrl}
                canEdit={canEditEnvironment}
            />
            {isEditing && (
                <Alert variant="info">
                    <Info />
                    <AlertDescription>
                        <span>
                            Changing the callback URL requires an active <InlineCode>308</InlineCode> redirect and updating the registered callback URL with all
                            OAuth API providers. Otherwise authorization attempts will fail.
                        </span>
                    </AlertDescription>
                    <AlertActions>
                        <AlertButton asChild>
                            <a href={CALLBACK_DOCS_URL} target="_blank" rel="noopener noreferrer">
                                View docs
                                <ArrowUpRight />
                            </a>
                        </AlertButton>
                    </AlertActions>
                </Alert>
            )}
        </SettingsCard>
    );
};
