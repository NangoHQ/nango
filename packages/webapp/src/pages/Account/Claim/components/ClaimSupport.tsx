import { Field, FieldLabel } from '@nangohq/design-system';

import { CopyInput } from '@/components/patterns/CopyInput';

export const SUPPORT_EMAIL = 'support@nango.dev';

export const ClaimSupport: React.FC<{ accountUuid?: string | undefined }> = ({ accountUuid }) => {
    return (
        <>
            <div className="flex flex-col gap-0.5">
                <p className="type-text-medium-md text-text-strong">Need help claiming your account?</p>
                <p className="type-text-regular-md text-text-secondary">
                    {accountUuid ? "Email our team with your account ID and we'll help you get set up." : "Email our team and we'll help you get set up."}
                </p>
            </div>
            <Field>
                <FieldLabel htmlFor="claim-support-email">Support email</FieldLabel>
                <CopyInput id="claim-support-email" mono value={SUPPORT_EMAIL} copyLabel="Copy support email" />
            </Field>
            {accountUuid && (
                <Field>
                    <FieldLabel htmlFor="claim-account-id">Account ID</FieldLabel>
                    <CopyInput id="claim-account-id" mono value={accountUuid} copyLabel="Copy account ID" />
                </Field>
            )}
        </>
    );
};
