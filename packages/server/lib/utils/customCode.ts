import { flagHasPlan } from '@nangohq/utils';

import type { CustomCodeAvailability, DBPlan } from '@nangohq/types';

export const customCodeNotEnabledError = {
    code: 'custom_code_not_enabled',
    message:
        'Custom functions are not enabled for this account. Upgrade to a paid plan or contact support@nango.dev to get access. Catalog templates still work.'
} as const;

export function canUseCustomCode(plan: Pick<DBPlan, 'can_use_custom_code'> | null | undefined): boolean {
    if (!flagHasPlan) {
        return true;
    }
    return Boolean(plan?.can_use_custom_code);
}

export function getCustomCodeAvailability(plan: Parameters<typeof canUseCustomCode>[0]): CustomCodeAvailability {
    return canUseCustomCode(plan) ? 'enabled' : 'not_available';
}
