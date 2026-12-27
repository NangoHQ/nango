import { Err, Ok } from '@nangohq/utils';

import type {
    BillingClient,
    BillingCustomer,
    BillingInvoicingDetails,
    BillingOverdueInvoices,
    BillingPeriodCosts,
    BillingPlan,
    BillingSpendAlert,
    BillingSubscription,
    BillingUpcomingInvoice,
    BillingUsageMetrics,
    DBTeam,
    GetBillingUsageOpts,
    PlanChangeRequest
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';

/**
 * Stub billing client for local dev / self-hosted setups with no Orb configured.
 * Selected in index.ts when `ORB_API_KEY` is unset. Calls return a benign
 * success so flows that touch billing (e.g. the billing-usage dashboard, which
 * still reads its actual numbers from ClickHouse) don't fail on the missing Orb
 * dependency. Deployed environments always set `ORB_API_KEY` and use OrbClient.
 */
function stubCustomer(
    accountId: number,
    details?: Pick<BillingInvoicingDetails, 'legalEntityName' | 'email'> & Partial<Pick<BillingInvoicingDetails, 'additionalEmails'>>
): BillingCustomer {
    return {
        id: `local-customer-${accountId}`,
        invoicingDetails: {
            legalEntityName: details?.legalEntityName ?? `Local account ${accountId}`,
            email: details?.email ?? `account-${accountId}@local.nango.dev`,
            additionalEmails: details?.additionalEmails ?? [],
            address: null,
            taxId: null
        },
        portalUrl: null
    };
}

export class NoopBillingClient implements BillingClient {
    linkStripeToCustomer(_teamId: number, _customerId: string): Promise<Result<void>> {
        return Promise.resolve(Ok(undefined));
    }

    getOrCreateCustomer(accountId: number, defaultTo: Pick<BillingInvoicingDetails, 'legalEntityName' | 'email'>): Promise<Result<BillingCustomer>> {
        return Promise.resolve(Ok(stubCustomer(accountId, defaultTo)));
    }

    getCustomer(accountId: number): Promise<Result<BillingCustomer>> {
        return Promise.resolve(Ok(stubCustomer(accountId)));
    }

    putCustomer(accountId: number, invoicingDetails: BillingInvoicingDetails): Promise<Result<BillingCustomer>> {
        return Promise.resolve(Ok(stubCustomer(accountId, invoicingDetails)));
    }

    getSubscription(accountId: number): Promise<Result<BillingSubscription>> {
        return Promise.resolve(
            Ok({
                id: `local-sub-${accountId}`,
                planExternalId: 'free',
                hasGrowthFeatures: false,
                growthFeaturesEndsAt: null,
                growthFeaturesPriceIntervalId: null
            })
        );
    }

    getPlanVersion(_subscriptionId: string): Promise<Result<number>> {
        return Promise.resolve(Err(new Error('billing_disabled')));
    }

    getOverdueInvoices(_accountId: number): Promise<Result<BillingOverdueInvoices>> {
        return Promise.resolve(Ok({ hasOverdue: false }));
    }

    getUpcomingInvoice(_subscriptionId: string): Promise<Result<BillingUpcomingInvoice | null>> {
        return Promise.resolve(Ok(null));
    }

    getPeriodCosts(_subscriptionId: string, _timeframe?: { start: Date; end: Date }): Promise<Result<BillingPeriodCosts | null>> {
        return Promise.resolve(Ok(null));
    }

    getSpendAlert(_subscriptionId: string): Promise<Result<BillingSpendAlert | null>> {
        return Promise.resolve(Ok(null));
    }

    setSpendAlert(subscriptionId: string, opts: { thresholdInCents: number }): Promise<Result<BillingSpendAlert>> {
        return Promise.resolve(Ok({ id: `local-alert-${subscriptionId}`, thresholdInCents: opts.thresholdInCents, currency: 'USD' }));
    }

    removeSpendAlert(_subscriptionId: string): Promise<Result<void>> {
        return Promise.resolve(Ok(undefined));
    }

    createSubscription(team: DBTeam, planExternalId: string): Promise<Result<BillingSubscription>> {
        return Promise.resolve(
            Ok({ id: `local-sub-${team.id}`, planExternalId, hasGrowthFeatures: false, growthFeaturesEndsAt: null, growthFeaturesPriceIntervalId: null })
        );
    }

    getUsage(_subscriptionId: string, _opts?: GetBillingUsageOpts): Promise<Result<BillingUsageMetrics>> {
        return Promise.resolve(Ok({}));
    }

    upgrade(_opts: PlanChangeRequest): Promise<Result<{ pendingChangeId: string; amountInCents: number | null }>> {
        return Promise.resolve(Ok({ pendingChangeId: 'local-pending-change', amountInCents: null }));
    }

    downgrade(_opts: PlanChangeRequest): Promise<Result<{ changeAt: Date | null }>> {
        return Promise.resolve(Ok({ changeAt: null }));
    }

    applyPendingChanges(_opts: {
        pendingChangeId: string;
        payment?: { externalId: string; amountCollected: string } | undefined;
    }): Promise<Result<BillingSubscription>> {
        return Promise.resolve(
            Ok({ id: 'local-sub', planExternalId: 'free', hasGrowthFeatures: false, growthFeaturesEndsAt: null, growthFeaturesPriceIntervalId: null })
        );
    }

    startGrowthAddon(_opts: { subscriptionId: string }): Promise<Result<{ priceIntervalId: string | null }>> {
        return Promise.resolve(Ok({ priceIntervalId: 'local-price-interval' }));
    }

    endGrowthAddon(_opts: { subscriptionId: string; priceIntervalId: string }): Promise<Result<{ growthFeaturesEndsAt: Date | null }>> {
        return Promise.resolve(Ok({ growthFeaturesEndsAt: null }));
    }

    cancelPendingChanges(_opts: { pendingChangeId: string }): Promise<Result<void>> {
        return Promise.resolve(Ok(undefined));
    }

    verifyWebhookSignature(_body: string, _headers: Record<string, unknown>, _secret: string): Result<true> {
        return Ok(true);
    }

    getPlanById(planId: string): Promise<Result<BillingPlan>> {
        return Promise.resolve(Ok({ id: planId, external_plan_id: planId }));
    }
}
