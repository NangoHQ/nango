import db from '@nangohq/database';
import { report } from '@nangohq/utils';

import type { SignupAdvertising } from '@nangohq/types';

/** Meta drops click ids older than 90 days, so an older click no longer attributes a conversion. */
const MAX_CLICK_AGE_MS = 90 * 24 * 60 * 60 * 1000;

const fresh = (clickAt: number | undefined, now: number): boolean =>
    clickAt !== undefined && Number.isFinite(clickAt) && clickAt <= now && now - clickAt < MAX_CLICK_AGE_MS;

/**
 * The ad click stored on the account at signup, trimmed to the clicks still young enough to attribute a conversion.
 * Returns nothing when there was no consented click or every click is too old.
 */
export function conversionAdvertising(stored: SignupAdvertising | null | undefined, now = Date.now()): SignupAdvertising | undefined {
    if (!stored || typeof stored !== 'object' || (stored.advertising_consent_method !== 'explicit' && stored.advertising_consent_method !== 'implied')) {
        return;
    }

    const result: SignupAdvertising = {
        advertising_consent_method: stored.advertising_consent_method,
        advertising_consent_timestamp: stored.advertising_consent_timestamp
    };
    // fbc is fb.1.<click ms>.<fbclid>
    if (typeof stored.advertising_fbc === 'string' && fresh(Number(stored.advertising_fbc.split('.')[2]), now)) {
        result.advertising_fbc = stored.advertising_fbc;
    }
    const opprefClickAt = stored.advertising_oppref_click_timestamp;
    if (typeof stored.advertising_oppref === 'string' && opprefClickAt && fresh(Date.parse(opprefClickAt), now)) {
        result.advertising_oppref = stored.advertising_oppref;
        result.advertising_oppref_click_timestamp = opprefClickAt;
    }

    return result.advertising_fbc || result.advertising_oppref ? result : undefined;
}

/** Plans that cost nothing. Moving from one of these to any other plan is the account's first paid conversion. */
const FREE_PLANS = new Set(['free', 'free-uncapped']);

export function isUpgradeFromFree({ previousPlan, plan, isDowngrade }: { previousPlan: string; plan: string; isDowngrade: boolean }): boolean {
    return !isDowngrade && FREE_PLANS.has(previousPlan) && !FREE_PLANS.has(plan);
}

/**
 * Whether the integration just created in this environment is the account's first one ever (across every environment,
 * deleted integrations included), with the signup ad click when it is. Reads the primary so the new row is counted.
 * Never throws: tracking must not fail integration creation.
 */
export async function firstIntegrationProperties(environmentId: number): Promise<{ is_first_integration?: boolean } & Partial<SignupAdvertising>> {
    try {
        const row = await db.knex
            .select<{
                signup_advertising: SignupAdvertising | null;
                integration_count: number;
            }>('a.signup_advertising', db.knex.raw('(SELECT COUNT(*) FROM _nango_configs c JOIN _nango_environments e2 ON e2.id = c.environment_id WHERE e2.account_id = a.id)::int AS integration_count'))
            .from('_nango_environments as e')
            .join('_nango_accounts as a', 'a.id', 'e.account_id')
            .where('e.id', environmentId)
            .first();
        if (!row) {
            return {};
        }

        const isFirst = row.integration_count === 1;
        return { is_first_integration: isFirst, ...(isFirst ? conversionAdvertising(row.signup_advertising) : undefined) };
    } catch (err) {
        report(err);
        return {};
    }
}
