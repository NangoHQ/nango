import * as z from 'zod';

import { unmapIpv4 } from '@nangohq/shared';
import { flagHasPlan, flags } from '@nangohq/utils';

import type { ApiKeyIpAllowlistAvailability, DBPlan } from '@nangohq/types';

// A client behind an IPv4-mapped address is matched by its IPv4 form, so a mapped entry would never match.
const allowedIpSchema = z
    .union([z.ipv4(), z.cidrv4(), z.ipv6(), z.cidrv6()])
    .refine((entry) => unmapIpv4(entry.split('/')[0]!) === entry.split('/')[0], { message: 'Use the IPv4 form of an IPv4-mapped address' });

export const apiKeyAllowedIpsSchema = z.array(allowedIpSchema).max(100);

export const apiKeyAllowedIpsDisabledError = { code: 'feature_disabled', message: 'IP allowlists for API keys are not available on this plan' } as const;

type Plan = Pick<DBPlan, 'has_api_key_ip_allowlist'> | null | undefined;

export function getApiKeyIpAllowlistAvailability(plan: Plan): ApiKeyIpAllowlistAvailability {
    const enabled = flagHasPlan ? Boolean(plan?.has_api_key_ip_allowlist) : flags.hasPaidFeaturesWithoutPlan;
    return enabled ? 'enabled' : 'not_available';
}

/** Clearing the list is always allowed, so an account that loses the feature can still remove a restriction. */
export function canSetApiKeyAllowedIps(allowedIps: string[] | undefined, plan: Plan): boolean {
    return !allowedIps?.length || getApiKeyIpAllowlistAvailability(plan) === 'enabled';
}
