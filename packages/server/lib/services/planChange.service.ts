import { billing, getStripe } from '@nangohq/billing';
import db from '@nangohq/database';
import {
    canHaveGrowthAddon,
    firstPaidPlanProperties,
    getPlanDefinition,
    handlePlanChanged,
    productTracking,
    setGrowthAddon,
    updatePlanByTeam
} from '@nangohq/shared';
import { Err, getLogger, Ok, report } from '@nangohq/utils';

import { clearSpendAlertOnPlanChange } from './spendAlertNotification.service.js';

import type { AppliedPlanChange } from '@nangohq/shared';
import type { BillingSubscription, DBPlan, DBTeam, PlanDefinition, Result } from '@nangohq/types';
import type Stripe from 'stripe';

const logger = getLogger('Server.PlanChange');

export interface PlanUpgradeResult {
    paymentIntent?: Stripe.PaymentIntent | undefined;
    paymentMode: 'in-arrears' | 'some-up-front';
}

export interface PlanChangeContext {
    team: DBTeam;
    currentPlan: DBPlan;
    currentPlanDefinition: PlanDefinition;
    requestedPlanDefinition: PlanDefinition;
    subscriptionId: string;
    requested: {
        /** Orb external plan id. */
        newPlanCode: string;
        /** Whether growth features should be enabled. */
        withGrowthFeatures: boolean;
    };
}

export type PlanChange = 'upgrade' | 'downgrade';
export type AddonChange = 'enable' | 'disable';

export interface PlanChanges {
    plan: PlanChange | null;
    addon: AddonChange | null;
}

export type PlanChangeErrorCode =
    | 'invalid_plan'
    | 'no_subscription'
    | 'plan_not_changeable'
    | 'out_of_sync'
    | 'transition_not_allowed'
    | 'no_change_requested'
    | 'growth_features_unavailable'
    | 'not_linked_to_stripe'
    | 'already_scheduled'
    | 'upgrade_failed'
    | 'downgrade_failed'
    | 'addon_failed';

export class PlanChangeError extends Error {
    constructor(
        public readonly code: PlanChangeErrorCode,
        options?: { cause?: unknown }
    ) {
        super(code, options);
    }
}

export function getPlanChangeContext(
    team: DBTeam,
    currentPlan: DBPlan | null,
    newPlanCode: string,
    withGrowthFeatures: boolean
): Result<PlanChangeContext, PlanChangeError> {
    const definition = currentPlan ? getPlanDefinition(currentPlan.name) : null;
    const requestedDefinition = getPlanDefinition(newPlanCode as DBPlan['name']);
    if (!currentPlan || !definition || !requestedDefinition) {
        return Err(new PlanChangeError('invalid_plan'));
    }
    if (!currentPlan.orb_subscription_id) {
        return Err(new PlanChangeError('no_subscription'));
    }
    if (!definition.canChange) {
        return Err(new PlanChangeError('plan_not_changeable'));
    }

    return Ok({
        team,
        currentPlan: currentPlan,
        currentPlanDefinition: definition,
        requestedPlanDefinition: requestedDefinition,
        subscriptionId: currentPlan.orb_subscription_id,
        requested: {
            newPlanCode: newPlanCode,
            withGrowthFeatures
        }
    });
}

function isAddonDisablingScheduled(subscription: BillingSubscription): boolean {
    return subscription.growthFeaturesEndsAt !== null;
}

export function resolvePlanChange(context: PlanChangeContext, subscription: BillingSubscription): Result<PlanChanges, PlanChangeError> {
    const { currentPlan, currentPlanDefinition, requestedPlanDefinition, subscriptionId, requested } = context;

    // Our record is a mirror of Orb's, so if it drifts, fail loudly rather than attempting the change
    if (
        subscription.id !== subscriptionId ||
        subscription.planExternalId !== currentPlan.name ||
        subscription.hasGrowthFeatures !== currentPlan.has_growth_features
    ) {
        return Err(
            new PlanChangeError('out_of_sync', {
                cause: {
                    ours: { subscriptionId, planId: currentPlan.name, hasGrowthFeatures: currentPlan.has_growth_features },
                    theirs: { subscriptionId: subscription.id, planId: subscription.planExternalId, hasGrowthFeatures: subscription.hasGrowthFeatures }
                }
            })
        );
    }

    // The Growth add-on is only available for a subset of the available plans; reject any request to
    // add it to a plan outside of that set.
    if (requested.withGrowthFeatures && !canHaveGrowthAddon(requestedPlanDefinition.code)) {
        return Err(new PlanChangeError('growth_features_unavailable'));
    }

    // Resolve the plan change direction: to upgrade, downgrade or do nothing.
    let planChange: PlanChange | null = null;
    if (requested.newPlanCode !== currentPlanDefinition.code) {
        // Staying on a retired plan is not a transition, so the lockout only applies to a real move
        if (requestedPlanDefinition.retired) {
            return Err(new PlanChangeError('transition_not_allowed'));
        }
        if (currentPlanDefinition.nextPlan?.includes(requested.newPlanCode)) {
            planChange = 'upgrade';
        } else if (currentPlanDefinition.prevPlan?.includes(requested.newPlanCode)) {
            planChange = 'downgrade';
        } else {
            return Err(new PlanChangeError('transition_not_allowed'));
        }
    }

    // Resolve the add-on change direction: to enable, disable or do nothing.
    let addonChange: AddonChange | null =
        requested.withGrowthFeatures === currentPlan.has_growth_features ? null : requested.withGrowthFeatures ? 'enable' : 'disable';

    if (addonChange === 'disable' && isAddonDisablingScheduled(subscription)) {
        if (!planChange) {
            // If the add-on is being disabled but it's disablement is already scheduled and no other
            // plan changes were made in the request, there's nothing left to do here.
            return Err(new PlanChangeError('already_scheduled'));
        }
        // Otherwise, ignore the request to disable it (as it is already scheduled to disable) so that
        // the plan change can be fulfilled.
        addonChange = null;
    }

    if (planChange === 'downgrade' && requested.newPlanCode === currentPlan.orb_future_plan) {
        return Err(new PlanChangeError('already_scheduled'));
    }

    if (!planChange && !addonChange) {
        return Err(new PlanChangeError('no_change_requested'));
    }

    return Ok({ plan: planChange, addon: addonChange });
}

/**
 * Applies a pending Orb subscription change and persists the resulting plan in the database.
 *
 * @param payment - What Stripe collected up front, recorded against the change so Orb doesn't try to
 * collect it again. Omit it for a plan billed fully in arrears: there is no base fee to charge when
 * the change is applied, only usage invoiced at the end of the period. Omitting it also leaves the
 * change unmarked as paid, so Orb invoices the period itself.
 */
export async function applyPendingPlanChange({
    team,
    pendingChangeId,
    payment
}: {
    team: DBTeam;
    pendingChangeId: string;
    payment?: { externalId: string; amountCollected: string } | undefined;
}): Promise<Result<void>> {
    const resApply = await billing.client.applyPendingChanges({ pendingChangeId, payment });
    if (resApply.isErr()) {
        return Err(new Error('failed_to_apply_pending_change', { cause: resApply.error }));
    }

    const subscription = resApply.value;

    const resChanged = await handlePlanChanged(db.knex, team, {
        newPlanCode: subscription.planExternalId,
        orbSubscriptionId: subscription.id
    });
    if (resChanged.isErr()) {
        return Err(new Error('failed_to_sync_applied_plan_change', { cause: resChanged.error }));
    }

    const planChange = resChanged.value;

    if (planChange) {
        logger.info(`Plan updated for account ${team.id} to ${resApply.value.planExternalId}`);
        await clearSpendAlertOnPlanChange({ accountId: team.id, subscriptionId: resApply.value.id });
        trackPlanUpdate({ team, planChange, isScheduled: false });
    }

    return Ok(undefined);
}

/** Billing Bot alerts on `plan_submit` and on scheduled non-downgrade updates. Pass `isScheduled: true` for a change applied right after its request and it alerts twice. */
export function trackPlanUpdate({ team, planChange, isScheduled }: { team: DBTeam; planChange: AppliedPlanChange; isScheduled: boolean }): void {
    const { previousPlan, updatedPlan, isDowngrade } = planChange;
    // Tracking off (no PostHog key: tests, self-hosted): no event, so no first-paid-plan claim either.
    if (!productTracking.client) {
        return;
    }
    // Fire and forget: the account's first paid plan is a conversion, claimed once on the account so it is sent once,
    // and it carries the signup ad click for ad-platform destinations. The request's tracking context carries over.
    void firstPaidPlanProperties(team.id, updatedPlan.name).then((firstPaid) => {
        productTracking.track({
            name: 'billing:plan_update',
            team,
            plan: updatedPlan,
            eventProperties: {
                previous_plan: previousPlan.name,
                plan: updatedPlan.name,
                previous_has_growth_addon: previousPlan.has_growth_features,
                has_growth_addon: updatedPlan.has_growth_features,
                is_downgrade: isDowngrade,
                is_scheduled: isScheduled,
                ...firstPaid
            }
        });
    });
}

/**
 * Schedules an upgrade in Orb and settles it, either by collecting the base fee or, when there is
 * nothing payable now, by applying the change immediately.
 */
export async function upgradePlan(context: PlanChangeContext): Promise<Result<PlanUpgradeResult, PlanChangeError>> {
    const { team, currentPlan, subscriptionId, requested } = context;
    if (!currentPlan.stripe_payment_id || !currentPlan.stripe_customer_id) {
        return Err(new PlanChangeError('not_linked_to_stripe'));
    }

    try {
        // NOTE: we always schedule the upgrade as a pending change.
        // Whether we'll settle the change synchronously or asynchronously (via webhook) depends on whether we need to charge the
        // customer first (up front vs in-arrears). When charging the customer up front, we rely on Stripe and thus must await
        // the payment confirmation via webhook.
        const resUpgrade = await billing.upgrade({ subscriptionId, planExternalId: requested.newPlanCode });
        if (resUpgrade.isErr()) {
            return Err(new PlanChangeError('upgrade_failed', { cause: resUpgrade.error }));
        }
        const pendingChangeId = resUpgrade.value.pendingChangeId;

        if (!resUpgrade.value.amountInCents) {
            // Orb reported no pending payments found, so apply the pending change inline rather than
            // asynchronously (via Stripe's webhook).
            const applied = await applyPendingPlanChange({ team, pendingChangeId });
            if (applied.isErr()) {
                return Err(new PlanChangeError('upgrade_failed', { cause: applied.error }));
            }

            return Ok({ paymentMode: 'in-arrears' });
        }

        const stripe = getStripe();

        // Create a payment intent to confirm the card
        const paymentIntent = await stripe.paymentIntents.create({
            metadata: { accountUuid: team.uuid },
            amount: Math.round(resUpgrade.value.amountInCents),
            currency: 'usd',
            customer: currentPlan.stripe_customer_id,
            payment_method: currentPlan.stripe_payment_id
        });

        return Ok({
            paymentMode: 'some-up-front',
            ...(paymentIntent.status === 'succeeded' ? {} : { paymentIntent })
        });
    } catch (err) {
        return Err(new PlanChangeError('upgrade_failed', { cause: err }));
    }
}

/** Schedules a downgrade in Orb, which takes effect at the end of the current term. */
export async function downgradePlan(context: PlanChangeContext): Promise<Result<void, PlanChangeError>> {
    const { team, currentPlan, subscriptionId, requested } = context;

    if (requested.newPlanCode !== 'free' && (!currentPlan.stripe_payment_id || !currentPlan.stripe_customer_id)) {
        return Err(new PlanChangeError('not_linked_to_stripe'));
    }

    const resDowngrade = await billing.downgrade({ subscriptionId, planExternalId: requested.newPlanCode });
    if (resDowngrade.isErr()) {
        return Err(new PlanChangeError('downgrade_failed', { cause: resDowngrade.error }));
    }

    const { changeAt } = resDowngrade.value;
    if (changeAt) {
        const updated = await updatePlanByTeam(db.knex, { account_id: team.id, orb_future_plan: requested.newPlanCode, orb_future_plan_at: changeAt });
        // Orb has scheduled the change, so failing the request here would only invite a second one
        if (updated.isErr()) {
            report(new Error('failed_to_record_scheduled_downgrade', { cause: updated.error }), { accountId: team.id });
        }
    }

    return Ok(undefined);
}

export function trackPlanChange(context: PlanChangeContext, change: PlanChanges): void {
    const { team, currentPlan, requested } = context;

    productTracking.track({
        name: 'billing:plan_submit',
        team,
        plan: null,
        eventProperties: {
            previous_plan: currentPlan.name,
            plan: requested.newPlanCode,
            previous_has_growth_addon: currentPlan.has_growth_features,
            has_growth_addon: requested.withGrowthFeatures,
            is_downgrade: change.plan === 'downgrade'
        }
    });
}

export async function enableGrowthAddon(context: PlanChangeContext): Promise<Result<void, PlanChangeError>> {
    const { team, subscriptionId } = context;

    const resStart = await billing.startGrowthAddon({ subscriptionId });
    if (resStart.isErr()) {
        return Err(new PlanChangeError('addon_failed', { cause: resStart.error }));
    }

    const resRecord = await setGrowthAddon(db.knex, team, { hasGrowthFeatures: true });
    if (resRecord.isErr()) {
        return Err(new PlanChangeError('addon_failed', { cause: resRecord.error }));
    }

    return Ok(undefined);
}

export async function disableGrowthAddon(context: PlanChangeContext, subscription: BillingSubscription): Promise<Result<void, PlanChangeError>> {
    const { team, subscriptionId } = context;

    if (!subscription.growthFeaturesPriceIntervalId) {
        return Err(new PlanChangeError('addon_failed', { cause: `Growth add-on price interval not found in subscription: ${subscriptionId}` }));
    }

    const resEnd = await billing.endGrowthAddon({ subscriptionId, priceIntervalId: subscription.growthFeaturesPriceIntervalId });
    if (resEnd.isErr()) {
        return Err(new PlanChangeError('addon_failed', { cause: resEnd.error }));
    }

    const resRecord = await setGrowthAddon(db.knex, team, { hasGrowthFeatures: true, endsAt: resEnd.value.growthFeaturesEndsAt });
    if (resRecord.isErr()) {
        return Err(new PlanChangeError('addon_failed', { cause: resRecord.error }));
    }

    return Ok(undefined);
}
