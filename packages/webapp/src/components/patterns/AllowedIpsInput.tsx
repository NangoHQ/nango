import { Plus, X } from 'lucide-react';
import * as z from 'zod';

import { Button, Field, FieldDescription, FieldError, IconButton, Input } from '@nangohq/design-system';

import { useMeta } from '@/hooks/useMeta';
import { PermissionGate } from './PermissionGate';

import type { ApiKeyIpAllowlistAvailability } from '@nangohq/types';

const UNAVAILABLE = "IP allowlists aren't available on your plan. Upgrade to restrict an API key to your IP addresses.";

const MAX_ENTRIES = 100;
const entrySchema = z.union([z.ipv4(), z.cidrv4()]);
const isValidEntry = (entry: string) => entrySchema.safeParse(entry).success;

const NOT_APPLIED = "These addresses aren't applied on your plan, so the key can be used from anywhere.";

export function useApiKeyIpAllowlistAvailability(): ApiKeyIpAllowlistAvailability | undefined {
    const { data: meta } = useMeta();
    return meta?.data.apiKeyIpAllowlist;
}

export function allowedIpsLabel(allowedIps: string[], availability: ApiKeyIpAllowlistAvailability | undefined): { label: string; title: string } {
    if (allowedIps.length === 0) return { label: 'Anywhere', title: '' };
    const addresses = allowedIps.join(', ');
    if (availability === 'not_available') return { label: 'Anywhere (allowlist not applied)', title: `${NOT_APPLIED} ${addresses}` };
    return { label: allowedIps.length === 1 ? '1 IP address' : `${allowedIps.length} IP addresses`, title: addresses };
}

interface AllowedIps {
    entries: string[];
    changed: boolean;
    error: string | null;
    available: boolean;
    notApplied: boolean;
}

export function useAllowedIps(rows: string[], saved: string[] = []): AllowedIps {
    const availability = useApiKeyIpAllowlistAvailability();
    const available = availability === 'enabled';
    const entries = rows.map((row) => row.trim()).filter(Boolean);
    const changed = entries.join(',') !== saved.join(',');

    let error: string | null = null;
    if (!entries.every(isValidEntry)) {
        error = 'Use an IPv4 address or CIDR range, such as 203.0.113.7 or 10.0.0.0/8.';
    } else if (entries.length > MAX_ENTRIES) {
        error = `A key can have up to ${MAX_ENTRIES} addresses.`;
    } else if (!available && changed && entries.length > 0) {
        error = "IP allowlists aren't available on your plan. You can only remove addresses.";
    }

    return { entries, changed, error, available, notApplied: availability === 'not_available' && entries.length > 0 };
}

export const AllowedIpsInput: React.FC<{
    id: string;
    rows: string[];
    onChange: (rows: string[]) => void;
    allowedIps: AllowedIps;
    disabled?: boolean;
}> = ({ id, rows, onChange, allowedIps: { error, available, notApplied }, disabled = false }) => {
    return (
        <Field data-invalid={!!error}>
            <div className="flex w-full flex-col gap-2">
                {rows.map((row, index) => {
                    const invalid = !!row.trim() && !isValidEntry(row.trim());
                    return (
                        // Rows have no identity of their own and are only ever edited in place or removed.
                        <div key={index} className="flex items-center gap-2">
                            <div className="flex-1">
                                <Input
                                    id={index === 0 ? id : undefined}
                                    value={row}
                                    placeholder="e.g. 203.0.113.7 or 10.0.0.0/8"
                                    onChange={(e) => onChange(rows.map((current, i) => (i === index ? e.target.value : current)))}
                                    disabled={disabled}
                                    aria-label="IP address or CIDR range"
                                    aria-invalid={invalid}
                                    autoComplete="off"
                                />
                            </div>
                            <IconButton
                                type="button"
                                size="sm"
                                variant="ghost"
                                label={`Remove ${row.trim() || `IP address ${index + 1}`}`}
                                disabled={disabled}
                                onClick={() => onChange(rows.filter((_, i) => i !== index))}
                            >
                                <X />
                            </IconButton>
                        </div>
                    );
                })}
                <div>
                    <PermissionGate condition={available} message={UNAVAILABLE}>
                        {(allowed) => (
                            <Button
                                id={rows.length === 0 ? id : undefined}
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={disabled || !allowed}
                                onClick={() => onChange([...rows, ''])}
                            >
                                <Plus />
                                Add IP address
                            </Button>
                        )}
                    </PermissionGate>
                </div>
            </div>
            {notApplied && !error && <FieldDescription>{NOT_APPLIED}</FieldDescription>}
            {error && <FieldError>{error}</FieldError>}
        </Field>
    );
};
