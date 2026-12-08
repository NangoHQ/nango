import { forwardRef } from 'react';

import { CopyButton, InputGroup, InputGroupAddon, InputGroupInput } from '@nangohq/design-system';

import type { InputProps } from '@nangohq/design-system';

export interface CopyInputProps extends Omit<InputProps, 'type' | 'value' | 'defaultValue' | 'readOnly' | 'onChange' | 'onCopy'> {
    value: string;
    copyLabel?: string;
    onCopy?: (value: string) => void;
}

export const CopyInput = forwardRef<HTMLInputElement, CopyInputProps>(({ value, copyLabel, onCopy, disabled, ...props }, ref) => (
    <InputGroup>
        <InputGroupInput ref={ref} tabIndex={-1} readOnly value={value} disabled={disabled} {...props} />
        <InputGroupAddon align="inline-end">
            <CopyButton value={value} label={copyLabel} onCopy={onCopy} disabled={disabled} />
        </InputGroupAddon>
    </InputGroup>
));
CopyInput.displayName = 'CopyInput';
