import { isOnNewPricing } from '@nangohq/shared';

import type { ApiPlan, DBPlan } from '@nangohq/types';

export function planToApi(plan: DBPlan): ApiPlan {
    return {
        ...plan,
        orb_future_plan_at: plan.orb_future_plan_at?.toISOString() || null,
        orb_subscribed_at: plan.orb_subscribed_at?.toISOString() || null,
        growth_features_starts_at: plan.growth_features_starts_at?.toISOString() || null,
        growth_features_ends_at: plan.growth_features_ends_at?.toISOString() || null,
        created_at: plan.created_at.toISOString(),
        updated_at: plan.updated_at.toISOString(),
        is_on_new_pricing: isOnNewPricing(plan)
    };
}
