import { Lock } from 'lucide-react';
import { useId } from 'react';
import { Controller } from 'react-hook-form';

import {
    Field,
    FieldDescription,
    FieldError,
    FieldLabel,
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
    InputGroupText,
    SecretInput,
    Textarea
} from '@nangohq/design-system';

import { SelectInput } from '@/components/SelectInput';
import { useI18n } from '@/lib/i18n';

import type { ResolvedField } from './resolveField';
import type { Control, ControllerRenderProps } from 'react-hook-form';

interface ControlProps {
    field: ResolvedField;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    input: ControllerRenderProps<any, string>;
    id: string;
    invalid: boolean;
    describedBy?: string;
}

const FieldControl: React.FC<ControlProps> = ({ field, input, id, invalid, describedBy }) => {
    const { t } = useI18n();
    const value = typeof input.value === 'string' ? input.value : '';
    const aria = { 'aria-invalid': invalid, 'aria-describedby': describedBy, 'aria-required': !field.optional };
    const readOnly = field.mode === 'readonly';

    if (field.kind === 'select') {
        return (
            <SelectInput
                {...aria}
                disabled={readOnly}
                id={id}
                name={input.name}
                optional={field.optional}
                options={field.options}
                placeholder={field.placeholder || field.label}
                ref={input.ref}
                value={value}
                onBlur={input.onBlur}
                onChange={input.onChange}
            />
        );
    }

    if (field.kind === 'textarea') {
        return (
            <Textarea
                {...aria}
                ref={input.ref}
                autoComplete="off"
                disabled={readOnly}
                id={id}
                name={input.name}
                placeholder={field.placeholder}
                rows={4}
                spellCheck={false}
                value={value}
                onBlur={input.onBlur}
                onChange={input.onChange}
            />
        );
    }

    if (field.kind === 'secret' && !readOnly) {
        return (
            <SecretInput
                {...aria}
                ref={input.ref}
                editable
                autoComplete="off"
                id={id}
                labels={{ show: t('go.showValue'), hide: t('go.hideValue'), copy: t('common.copy') }}
                name={input.name}
                placeholder={field.placeholder}
                value={value}
                onBlur={input.onBlur}
                onChange={input.onChange}
            />
        );
    }

    return (
        <InputGroup>
            {field.prefix && (
                <InputGroupAddon>
                    <InputGroupText>{field.prefix}</InputGroupText>
                </InputGroupAddon>
            )}
            <InputGroupInput
                {...aria}
                ref={input.ref}
                autoComplete="off"
                disabled={readOnly}
                id={id}
                name={input.name}
                placeholder={field.placeholder}
                type={field.kind === 'secret' ? 'password' : 'text'}
                value={value}
                onBlur={input.onBlur}
                onChange={input.onChange}
            />
            {field.suffix && (
                <InputGroupAddon align="inline-end">
                    <InputGroupText>{field.suffix}</InputGroupText>
                </InputGroupAddon>
            )}
            {readOnly && (
                <InputGroupAddon align="inline-end">
                    <Lock aria-hidden="true" className="size-3" />
                </InputGroupAddon>
            )}
        </InputGroup>
    );
};

export const CredentialField: React.FC<{
    field: ResolvedField;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    control: Control<any>;
    onBlur?: (name: string) => void;
}> = ({ field, control, onBlur }) => {
    const { t } = useI18n();
    const id = useId();
    const descriptionId = `${id}-description`;
    const readOnlyId = `${id}-readonly`;
    const errorId = `${id}-error`;

    return (
        <Controller
            control={control}
            defaultValue={field.defaultValue}
            name={field.name}
            render={({ field: input, fieldState }) => {
                if (field.mode === 'hidden') {
                    return <input name={input.name} type="hidden" value={typeof input.value === 'string' ? input.value : ''} />;
                }
                const describedBy =
                    [field.description && descriptionId, field.mode === 'readonly' && readOnlyId, fieldState.error && errorId].filter(Boolean).join(' ') ||
                    undefined;
                return (
                    <Field>
                        <div className="flex items-center justify-between gap-2">
                            <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
                            {field.optional && <span className="text-ds-xs leading-ds-normal text-text-secondary">{t('go.optional')}</span>}
                        </div>
                        <FieldControl
                            describedBy={describedBy}
                            field={field}
                            id={id}
                            input={{
                                ...input,
                                onBlur: () => {
                                    input.onBlur();
                                    onBlur?.(field.name);
                                }
                            }}
                            invalid={Boolean(fieldState.error)}
                        />
                        {field.description && <FieldDescription id={descriptionId}>{field.description}</FieldDescription>}
                        {field.mode === 'readonly' && (
                            <span className="sr-only" id={readOnlyId}>
                                {t('go.prefilled')}
                            </span>
                        )}
                        <FieldError errors={[fieldState.error]} id={errorId} />
                    </Field>
                );
            }}
        />
    );
};
