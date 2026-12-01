import db from '@nangohq/database';
import { report } from '@nangohq/utils';

import { plansList } from '../services/plans/definitions.js';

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

/** Plans that cost nothing (basePrice 0): free, free-uncapped, startup-deal. Landing on any other plan is a paid plan. */
export const FREE_PLAN_CODES: readonly string[] = plansList.filter((plan) => plan.basePrice === 0).map((plan) => plan.code);

export function isPaidPlan(plan: string): boolean {
    return !FREE_PLAN_CODES.includes(plan);
}

type ConversionColumn = 'first_paid_plan_at' | 'first_integration_at';

/**
 * Marks the conversion as done on the account in one statement, so only the first caller wins, even when two happen
 * at once or the account later goes back to free and pays again. Returns the stored signup ad click when this call
 * claimed it, `false` when the account had already converted.
 */
async function claimFirstConversion(accountId: number, column: ConversionColumn): Promise<SignupAdvertising | null | false> {
    const rows = await db
        .knex<{ id: number; signup_advertising: SignupAdvertising | null }>('_nango_accounts')
        .where({ id: accountId })
        .whereNull(column)
        .update({ [column]: db.knex.fn.now() })
        .returning(['signup_advertising']);
    const row = rows[0];
    return row ? row.signup_advertising : false;
}

/**
 * For a plan change: `is_first_paid_plan` is true only the first time the account lands on a paid plan (from any free
 * plan, whichever way the change is classified), with the signup ad click when it's still fresh.
 * Never throws: tracking must not fail the plan change.
 */
export async function firstPaidPlanProperties(accountId: number, plan: string): Promise<{ is_first_paid_plan: boolean } & Partial<SignupAdvertising>> {
    if (!isPaidPlan(plan)) {
        return { is_first_paid_plan: false };
    }
    try {
        const claimed = await claimFirstConversion(accountId, 'first_paid_plan_at');
        return claimed === false ? { is_first_paid_plan: false } : { is_first_paid_plan: true, ...conversionAdvertising(claimed) };
    } catch (err) {
        report(err);
        return { is_first_paid_plan: false };
    }
}

/**
 * For a new integration: `is_first_integration` is true only for the account's first integration, from any source
 * (dashboard, API, MCP or Agent Playground), claimed atomically so concurrent creations can't both (or neither) count, with the signup ad click when it's still fresh.
 * Never throws: tracking must not fail integration creation.
 */
export async function firstIntegrationProperties(environmentId: number): Promise<{ is_first_integration?: boolean } & Partial<SignupAdvertising>> {
    try {
        const env = await db.knex.select<{ account_id: number }>('account_id').from('_nango_environments').where({ id: environmentId }).first();
        if (!env) {
            return {};
        }
        const claimed = await claimFirstConversion(env.account_id, 'first_integration_at');
        return claimed === false ? { is_first_integration: false } : { is_first_integration: true, ...conversionAdvertising(claimed) };
    } catch (err) {
        report(err);
        return {};
    }
}
