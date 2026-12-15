import type { SignupAcquisition } from '../account/acquisition.js';
import type { ApiEndpoint, ApiError } from '../api.js';
import type { AuditPolicy, NoAudit } from '../audit-trail/event.js';

export type PostAgentSignup = ApiEndpoint<{
    Audit: NoAudit<'no actor, the claim is audited as a signup'>;
    Method: 'POST';
    Path: '/agent-signup';
    Body: {
        agent_name?: string | undefined;
    };
    Error: ApiError<'too_many_request'>;
    Success: {
        data: {
            account: { uuid: string };
            environment: { name: string; uuid: string };
            api_key: { secret: string; expires_at: string };
            claim: { url: string; expires_at: string };
            instructions: string;
        };
    };
}>;

export type AgentSignupClaimState = 'unclaimed' | 'expired' | 'claimed';

/**
 * Returns the state of the agent signup claim, the account UUID, and the creation and expiration dates.
 * POST instead of GET because the claim token is sensitive information, sent in the body.
 */
export type PostAgentSignupClaimInfo = ApiEndpoint<{
    Audit: NoAudit<'non-auditable'>;
    Method: 'POST';
    Path: '/api/v1/agent-signup/claim-info';
    Body: {
        claim_token: string;
    };
    Error: ApiError<'not_found'>;
    Success: {
        data: {
            state: AgentSignupClaimState;
            account: { uuid: string };
            created_at: string;
            expires_at: string;
        };
    };
}>;

export type PostAgentSignupClaim = ApiEndpoint<{
    Audit: AuditPolicy<'app_auth', 'signup', 'account'>;
    Method: 'POST';
    Path: '/api/v1/agent-signup/claim';
    Body: {
        claim_token: string;
        email: string;
        name: string;
        password: string;
        acquisition?: SignupAcquisition | undefined;
    };
    Error:
        | ApiError<'invalid_claim_token'>
        | ApiError<'claim_expired'>
        | ApiError<'already_claimed'>
        | ApiError<'disposable_email'>
        | ApiError<'email_not_verified'>
        | ApiError<'user_already_exists'>
        | ApiError<'forbidden'>
        | ApiError<'error_creating_user'>;
    Success: {
        data: {
            uuid: string;
            verified: false;
        };
    };
}>;

export type PostAgentSignupClaimGoogle = ApiEndpoint<{
    Audit: NoAudit<'initiates SSO redirect, no auth state change'>;
    Method: 'POST';
    Path: '/api/v1/agent-signup/claim/google';
    Body: {
        claim_token: string;
        acquisition?: SignupAcquisition | undefined;
    };
    Success: {
        data: {
            url: string;
        };
    };
}>;

export type GetAgentSetupKey = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'GET';
    Path: '/api/v1/environment/agent-setup-key';
    Querystring: { env: string };
    Success: {
        data: {
            id: number;
            uuid: string;
            display_name: string;
            agent_name: string | null;
            expires_at: string;
        } | null;
    };
}>;
