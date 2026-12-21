import { Field, FieldError, Input } from '@nangohq/design-system';

import { useMeta } from '@/hooks/useMeta';
import { PermissionGate } from './PermissionGate';

const UNAVAILABLE = "IP allowlists aren't available on your plan. Upgrade to restrict an API key to your IP addresses.";

export function parseAllowedIps(value: string): string[] {
    return value.split(/[\s,]+/).filter(Boolean);
}

// The API does the real validation. This only catches obvious typos before the request.
export function allowedIpsError(value: string): string | null {
    return parseAllowedIps(value).every((entry) => /^[0-9a-f:.]+(\/\d{1,3})?$/i.test(entry)) ? null : 'Use IP addresses or CIDR ranges, separated by commas.';
}

export const AllowedIpsInput: React.FC<{ id: string; value: string; onChange: (value: string) => void; disabled?: boolean; hasSavedList?: boolean }> = ({
    id,
    value,
    onChange,
    disabled = false,
    hasSavedList = false
}) => {
    const { data: meta } = useMeta();
    // A saved list stays editable so it can be removed after the account loses the feature.
    const available = meta?.data.apiKeyIpAllowlist === 'enabled' || hasSavedList;
    const error = allowedIpsError(value);

    return (
        <PermissionGate condition={available} message={UNAVAILABLE} asChild>
            {(allowed) => (
                <div className="w-full">
                    <Field data-invalid={!!error}>
                        <Input
                            id={id}
                            value={value}
                            placeholder="e.g. 203.0.113.7, 10.0.0.0/8"
                            onChange={(e) => onChange(e.target.value)}
                            disabled={disabled || !allowed}
                            aria-invalid={!!error}
                            autoComplete="off"
                        />
                        {error && <FieldError>{error}</FieldError>}
                    </Field>
                </div>
            )}
        </PermissionGate>
    );
};
