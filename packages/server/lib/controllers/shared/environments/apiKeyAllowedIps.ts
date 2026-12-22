import * as z from 'zod';

import { flagHasPlan, flags } from '@nangohq/utils';

import type { ApiKeyIpAllowlistAvailability, DBPlan } from '@nangohq/types';

export const apiKeyAllowedIpsSchema = z.array(z.union([z.ipv4(), z.cidrv4()], { error: 'Must be an IPv4 address or an IPv4 CIDR range' })).max(100);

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
