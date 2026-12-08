import { flagHasPlan, flags } from '@nangohq/utils';

import type { DBPlan } from '@nangohq/types';

export function canExportOtel(plan: Pick<DBPlan, 'has_otel'> | null | undefined): boolean {
    if (!flagHasPlan) {
        return flags.hasPaidFeaturesWithoutPlan;
    }
    return Boolean(plan?.has_otel);
}

// An account without OTel export can still turn off an export it saved before losing access.
export function isClearingOtlpSettings({ endpoint, headers }: { endpoint: string | undefined; headers: unknown[] | undefined }): boolean {
    return endpoint === '' && (headers === undefined || headers.length === 0);
}
