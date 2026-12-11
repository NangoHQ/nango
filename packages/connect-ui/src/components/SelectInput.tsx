import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { forwardRef } from 'react';

const NONE = '__none__';

export interface SelectInputProps {
    id?: string;
    name?: string;
    value?: string;
    options: string[];
    placeholder?: string;
    optional?: boolean;
    disabled?: boolean;
    onChange?: (value: string) => void;
    onBlur?: () => void;
    'aria-invalid'?: boolean;
    'aria-describedby'?: string;
    'aria-required'?: boolean;
}

export const SelectInput = forwardRef<HTMLButtonElement, SelectInputProps>(
    ({ id, name, value, options, placeholder, optional, disabled, onChange, onBlur, ...aria }, ref) => {
        return (
            <SelectPrimitive.Root
                disabled={disabled}
                name={name}
                value={value || (optional ? NONE : value)}
                onOpenChange={(open) => !open && onBlur?.()}
                onValueChange={(v) => onChange?.(v === NONE ? '' : v)}
            >
                <SelectPrimitive.Trigger
                    {...aria}
                    className="flex h-8 w-full items-center justify-between gap-2 rounded-ds-sm border-ds-1 border-border-input bg-surface-input px-2.5 text-left text-ds-sm text-text-default outline-none transition-colors hover:border-border-input-hover focus-visible:border-focus-ring-default focus-visible:shadow-[inset_0_0_0_0.5px_var(--focus-ring-default)] aria-invalid:border-border-input-danger disabled:cursor-not-allowed disabled:bg-state-selected-muted disabled:text-text-disabled data-[placeholder]:text-text-placeholder"
                    id={id}
                    ref={ref}
                    type="button"
                >
                    <span className="min-w-0 truncate">
                        <SelectPrimitive.Value placeholder={placeholder} />
                    </span>
                    <SelectPrimitive.Icon asChild>
                        <ChevronDown aria-hidden="true" className="size-3 shrink-0 text-icon-secondary" />
                    </SelectPrimitive.Icon>
                </SelectPrimitive.Trigger>
                <SelectPrimitive.Portal>
                    <SelectPrimitive.Content
                        data-slot="select-content"
                        className="z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-y-auto rounded-ds-sm border-ds-hairline border-border-default bg-surface-panel p-1 shadow-container-panel"
                        position="popper"
                        sideOffset={4}
                    >
                        <SelectPrimitive.Viewport>
                            {optional && <Option value={NONE}>{placeholder}</Option>}
                            {options.map((option) => (
                                <Option key={option} value={option}>
                                    {option}
                                </Option>
                            ))}
                        </SelectPrimitive.Viewport>
                    </SelectPrimitive.Content>
                </SelectPrimitive.Portal>
            </SelectPrimitive.Root>
        );
    }
);
SelectInput.displayName = 'SelectInput';

const Option: React.FC<{ value: string; children: React.ReactNode }> = ({ value, children }) => {
    return (
        <SelectPrimitive.Item
            className="relative flex h-8 cursor-pointer select-none items-center rounded-ds-xs pl-2 pr-7 text-ds-md text-text-default outline-none data-[highlighted]:bg-surface-panel-muted"
            value={value}
        >
            <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
            <SelectPrimitive.ItemIndicator className="absolute right-2 flex items-center">
                <Check aria-hidden="true" className="size-3 text-icon-secondary" />
            </SelectPrimitive.ItemIndicator>
        </SelectPrimitive.Item>
    );
};
