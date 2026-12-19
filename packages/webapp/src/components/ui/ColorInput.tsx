import { forwardRef } from 'react';

import { InputGroup, InputGroupAddon, InputGroupInput } from '@nangohq/design-system';

import { cn } from '@/utils/utils';

import type { InputProps } from '@nangohq/design-system';

export const isValidCSSColor = (color: string): boolean => {
    if (!color) return false;

    // Create a temporary element to test the color
    const tempElement = document.createElement('div');
    tempElement.style.color = color;

    // If the color is invalid, the browser will ignore it and keep the default
    return tempElement.style.color !== '';
};

export interface ColorInputProps extends Omit<InputProps, 'type' | 'value'> {
    value: string;
    className?: string;
    placeholder?: string;
    label?: string;
    emptyColor?: string;
}

export const ColorInput = forwardRef<HTMLInputElement, ColorInputProps>(
    ({ value = '', className, placeholder = '#000000', disabled, label, emptyColor = 'transparent', ...props }, ref) => {
        const isValid = Boolean(value) && isValidCSSColor(value);
        const previewColor = isValid ? value : emptyColor;

        return (
            <InputGroup>
                <InputGroupInput value={value} ref={ref} type="text" mono placeholder={placeholder} disabled={disabled} {...props} />
                <InputGroupAddon>
                    <div
                        className={cn('size-3.5 rounded-ds-xs border-ds-hairline border-border-strong', disabled && 'opacity-50')}
                        style={{ backgroundColor: previewColor }}
                        title={`Color preview: ${isValid ? value : placeholder}`}
                    />
                </InputGroupAddon>
            </InputGroup>
        );
    }
);

ColorInput.displayName = 'ColorInput';
