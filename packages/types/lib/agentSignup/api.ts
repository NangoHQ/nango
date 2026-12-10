import type { ApiEndpoint, ApiError } from '../api.js';
import type { NoAudit } from '../audit-trail/event.js';

export type PostAgentSignup = ApiEndpoint<{
    Audit: NoAudit<'no actor: the account has no user until it is claimed, and the claim is audited as a signup'>;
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
