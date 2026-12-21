import { Field, FieldError, Input } from '@nangohq/design-system';

import { useMeta } from '@/hooks/useMeta';
import { PermissionGate } from './PermissionGate';

const UNAVAILABLE = "IP allowlists aren't available on your plan. Upgrade to restrict an API key to your IP addresses.";

interface AllowedIps {
    entries: string[];
    changed: boolean;
    error: string | null;
    /** The plan lacks the feature and there is no saved list to remove. */
    locked: boolean;
}

export function useAllowedIps(value: string, saved: string[] = []): AllowedIps {
    const { data: meta } = useMeta();
    const available = meta?.data.apiKeyIpAllowlist === 'enabled';
    const entries = value.split(/[\s,]+/).filter(Boolean);
    const changed = entries.join(',') !== saved.join(',');

    let error: string | null = null;
    // The API does the real validation. This only catches obvious typos before the request.
    if (!entries.every((entry) => /^[0-9a-f:.]+(\/\d{1,3})?$/i.test(entry))) {
        error = 'Use IP addresses or CIDR ranges, separated by commas.';
    } else if (!available && changed && entries.length > 0) {
        error = "IP allowlists aren't available on your plan. Clear the field to remove the restriction.";
    }

    return { entries, changed, error, locked: !available && saved.length === 0 };
}

export const AllowedIpsInput: React.FC<{
    id: string;
    value: string;
    onChange: (value: string) => void;
    allowedIps: AllowedIps;
    disabled?: boolean;
}> = ({ id, value, onChange, allowedIps: { error, locked }, disabled = false }) => {
    return (
        <PermissionGate condition={!locked} message={UNAVAILABLE} asChild>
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
