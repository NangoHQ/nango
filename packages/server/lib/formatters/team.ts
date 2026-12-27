import type { ApiTeam, DBTeam } from '@nangohq/types';

// Internal columns (BAA flag, signup ad click, conversion markers) are dropped, never forwarded.
export function teamToApi({
    has_baa: _hasBaa,
    signup_advertising: _signupAdvertising,
    first_paid_plan_at: _firstPaidPlanAt,
    first_integration_at: _firstIntegrationAt,
    suspended_at: _suspendedAt,
    suspended_reason: _suspendedReason,
    ...team
}: DBTeam): ApiTeam {
    return {
        ...team,
        created_at: team.created_at.toISOString(),
        updated_at: team.updated_at.toISOString()
    };
}
