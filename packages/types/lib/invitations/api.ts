import type { ApiEndpoint, ApiError } from '../api.js';
import type { AuditPolicy } from '../audit-trail/event.js';
import type { ApiInvitation, ApiTeam } from '../team/api.js';
import type { ApiUser } from '../user/api.js';
import type { AssignableUserRole } from '../user/db.js';

export type PostInvite = ApiEndpoint<{
    Audit: AuditPolicy<'member', 'invited', 'account'>;
    Method: 'POST';
    Path: '/api/v1/invite';
    Querystring: { env: string };
    /** role: an account-wide role, or a single environment role for now. Defaults to the instance's default role. */
    Body: { emails: string[]; role?: AssignableUserRole | undefined };
    Error: ApiError<'multiple_environment_roles_not_supported' | 'unknown_environment'>;
    Success: {
        data: { invited: string[] };
    };
}>;

export type DeleteInvite = ApiEndpoint<{
    Audit: AuditPolicy<'member', 'invite_revoked', 'account'>;
    Method: 'DELETE';
    Path: '/api/v1/invite';
    Querystring: { env: string };
    Body: { email: string };
    Success: {
        data: { success: boolean };
    };
}>;

export type GetInvite = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'GET';
    Path: '/api/v1/invite/:id';
    Params: { id: string };
    Success: {
        data: {
            invitedBy: ApiUser;
            invitation: ApiInvitation;
            newTeam: ApiTeam;
            newTeamUsers: number;
        };
    };
    Errors: ApiError<'not_found'>;
}>;

export type AcceptInvite = ApiEndpoint<{
    Audit: AuditPolicy<'member', 'invite_accepted', 'account'>;
    Method: 'POST';
    Path: '/api/v1/invite/:id';
    Params: { id: string };
    Success: {
        data: { success: boolean };
    };
}>;

export type DeclineInvite = ApiEndpoint<{
    Audit: AuditPolicy<'member', 'invite_declined', 'account'>;
    Method: 'DELETE';
    Path: '/api/v1/invite/:id';
    Params: { id: string };
    Success: {
        data: { success: boolean };
    };
}>;
