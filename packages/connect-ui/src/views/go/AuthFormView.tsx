import { ArrowUpRight, Info, TriangleAlert } from 'lucide-react';

import {
    Alert,
    AlertDescription,
    Button,
    CopyButton,
    Field,
    FieldDescription,
    FieldLabel,
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
    LinkButton
} from '@nangohq/design-system';

import { Screen } from '@/components/Screen';
import { IntegrationTile } from '@/components/Tile';
import { useI18n } from '@/lib/i18n';
import { useGlobal } from '@/lib/store';
import { telemetry } from '@/lib/telemetry';
import { CredentialField } from './CredentialField';
import { opensPopup, resolveField } from './resolveField';

import type { Integration, Provider } from './formDefinition';
import type { SimplifiedJSONSchema } from '@nangohq/types';
import type { UseFormReturn } from 'react-hook-form';

export type PopupIssue = 'blocked' | 'closed';

const FORM_ID = 'connect-ui-auth-form';

export interface AuthFormViewProps {
    provider: Provider;
    integration: Integration;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    form: UseFormReturn<any>;
    orderedFields: [string, number][];
    shouldAutoTrigger: boolean;
    preconfiguredParams: Record<string, unknown>;
    integrationConfigFallbackFields: Record<string, SimplifiedJSONSchema>;
    displayName: string;
    docsConnectUrl: string | null | undefined;
    awsExternalId: string;
    popupIssue: PopupIssue | null;
    loading: boolean;
    onSubmit: (values: Record<string, unknown>) => Promise<void>;
    onReopenPopup: () => void;
    onFieldBlur?: (name: string) => void;
}

export const AuthFormView: React.FC<AuthFormViewProps> = ({
    provider,
    integration,
    form,
    orderedFields,
    shouldAutoTrigger,
    preconfiguredParams,
    integrationConfigFallbackFields,
    displayName,
    docsConnectUrl,
    awsExternalId,
    popupIssue,
    loading,
    onSubmit,
    onReopenPopup,
    onFieldBlur
}) => {
    const { t } = useI18n();
    const { session, isSingleIntegration, isPreview, setIsDirty } = useGlobal();

    const fields = orderedFields.map(([name]) => resolveField({ name, provider, integration, preconfiguredParams, integrationConfigFallbackFields }));
    const hasEditableFields = fields.some((field) => field.mode === 'editable');
    const popup = opensPopup(provider);
    const invalidPreconfigured = shouldAutoTrigger && !form.formState.isValid;
    // Only on first connect: the customer puts this in their IAM trust policy. On reconnect the
    // stored external_id is reused server-side, so we hide it to avoid showing a fresh, misleading value.
    const showExternalId = provider.auth_mode === 'AWS_SIGV4' && Boolean(awsExternalId) && !session?.isReconnecting;

    const waitingForPopup = loading && popup;

    const submit = (
        <Button
            // Preview never submits, and an enabled button shows the brand color.
            disabled={waitingForPopup || (!isPreview && (!form.formState.isValid || Object.keys(form.formState.errors).length > 0))}
            form={FORM_ID}
            // A loading button hides its label, and the label is what tells the user to finish in the pop-up.
            loading={loading && !popup}
            size="lg"
            type="submit"
            variant="primary"
        >
            {submitLabel({ t, displayName, loading, popup, popupIssue, hasEditableFields })}
            {popupIssue === 'closed' && !loading && <ArrowUpRight aria-hidden="true" />}
        </Button>
    );

    return (
        <Screen
            action={
                <>
                    {popupIssue === 'closed' ? (
                        <div className="flex flex-col gap-6">
                            <Alert size="compact" variant="info">
                                <Info />
                                <AlertDescription>{t('go.popupClosed', { provider: displayName })}</AlertDescription>
                            </Alert>
                            {submit}
                        </div>
                    ) : (
                        submit
                    )}
                    {waitingForPopup && (
                        <div className="flex justify-center">
                            <LinkButton size="sm" tone="accent" onClick={onReopenPopup}>
                                {t('go.reopenPopup')}
                            </LinkButton>
                        </div>
                    )}
                </>
            }
            footnote={hasEditableFields && docsConnectUrl ? <DocsLink url={docsConnectUrl} /> : undefined}
            back={isSingleIntegration ? undefined : { to: '/integrations', onClick: () => setIsDirty(false) }}
            description={screenDescription({ t, displayName, popup, hasEditableFields })}
            inlineHeader={hasEditableFields}
            tile={<IntegrationTile logo={integration.logo} name={displayName} status={tileStatus({ hasEditableFields, invalidPreconfigured })} />}
            title={t('go.connectTitle', { provider: displayName })}
        >
            {popupIssue === 'blocked' && (
                <Alert role="alert" size="compact" variant="warning">
                    <TriangleAlert />
                    <AlertDescription>{t('go.popupBlocked')}</AlertDescription>
                </Alert>
            )}
            {invalidPreconfigured && !popupIssue && (
                <Alert role="alert" size="compact" variant="warning">
                    <TriangleAlert />
                    <AlertDescription>{t('go.invalidPreconfigured')}</AlertDescription>
                </Alert>
            )}
            {showExternalId && <ExternalIdField value={awsExternalId} />}
            <form className="flex flex-col gap-4" id={FORM_ID} onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}>
                {fields.map((field) => (
                    <CredentialField key={field.name} control={form.control} field={field} onBlur={onFieldBlur} />
                ))}
            </form>
        </Screen>
    );
};

type Translate = ReturnType<typeof useI18n>['t'];

function submitLabel({
    t,
    displayName,
    loading,
    popup,
    popupIssue,
    hasEditableFields
}: {
    t: Translate;
    displayName: string;
    loading: boolean;
    popup: boolean;
    popupIssue: PopupIssue | null;
    hasEditableFields: boolean;
}): string {
    if (loading) {
        return popup ? t('go.waitingFor', { provider: displayName }) : t('common.connecting');
    }
    if (popupIssue) {
        return t('common.tryAgain');
    }
    if (hasEditableFields) {
        return t('go.connect');
    }
    return t('go.connectTo', { provider: displayName });
}

function screenDescription({
    t,
    displayName,
    popup,
    hasEditableFields
}: {
    t: Translate;
    displayName: string;
    popup: boolean;
    hasEditableFields: boolean;
}): string {
    if (hasEditableFields) {
        return t('go.formDescription', { provider: displayName });
    }
    const willConnect = t('go.willConnect', { provider: displayName });
    return popup ? `${willConnect} ${t('go.popupWarning')}` : willConnect;
}

function tileStatus({ hasEditableFields, invalidPreconfigured }: { hasEditableFields: boolean; invalidPreconfigured: boolean }) {
    if (hasEditableFields) {
        return undefined;
    }
    return invalidPreconfigured ? 'warning' : 'connecting';
}

const DocsLink: React.FC<{ url: string }> = ({ url }) => {
    const { t } = useI18n();

    return (
        <p className="flex items-center justify-center gap-1.5 text-ds-xs leading-ds-normal text-text-secondary">
            {t('common.needHelp')}
            <LinkButton asChild rightIcon={<ArrowUpRight aria-hidden="true" />} size="sm" tone="accent">
                <a href={url} rel="noreferrer" target="_blank" onClick={() => telemetry('click:doc')}>
                    {t('common.viewGuide')}
                </a>
            </LinkButton>
        </p>
    );
};

const ExternalIdField: React.FC<{ value: string }> = ({ value }) => {
    const { t } = useI18n();

    return (
        <Field>
            <FieldLabel htmlFor="aws-external-id">{t('go.externalIdLabel')}</FieldLabel>
            <InputGroup>
                <InputGroupInput readOnly aria-describedby="aws-external-id-description" id="aws-external-id" value={value} />
                <InputGroupAddon align="inline-end">
                    <CopyButton copiedLabel={t('common.copied')} label={t('common.copy')} value={value} />
                </InputGroupAddon>
            </InputGroup>
            <FieldDescription id="aws-external-id-description">{t('go.externalIdDescription')}</FieldDescription>
        </Field>
    );
};
